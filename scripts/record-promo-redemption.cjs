/**
 * Record a promo-code redemption that was granted manually (e.g. a trial
 * extension applied straight in the Stripe Dashboard).
 *
 * The /api/promo/redeem route normally writes these records itself. When a code
 * is honoured out-of-band, this backfills the same bookkeeping so the code is
 * marked used and can't be handed out twice.
 *
 * Usage:
 *   node scripts/record-promo-redemption.cjs <email> <code> [--apply]
 *
 * Runs as a dry run unless --apply is passed.
 */

const path = require('path');
const fs = require('fs');

// FIREBASE_SERVICE_ACCOUNT is a multi-line single-quoted JSON blob, so pull it
// with a multi-line regex before the simple line-by-line pass.
try {
  const envPath = path.join(__dirname, '..', '.env.local');
  const raw = fs.readFileSync(envPath, 'utf8');
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    const m = raw.match(/^FIREBASE_SERVICE_ACCOUNT=\s*'([\s\S]*?)'\s*$/m);
    if (m) process.env.FIREBASE_SERVICE_ACCOUNT = m[1];
  }
  raw.split(/\r?\n/).forEach((line) => {
    const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      let v = m[2].trim();
      if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) v = v.slice(1, -1);
      process.env[m[1]] = v;
    }
  });
} catch (e) {
  console.error('Could not read .env.local:', e.message);
  process.exit(1);
}

if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  console.error('ERROR: FIREBASE_SERVICE_ACCOUNT required in .env.local');
  process.exit(1);
}

const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

const EMAIL = (process.argv[2] || '').trim().toLowerCase();
const CODE = (process.argv[3] || '').trim().toUpperCase();
const APPLY = process.argv.includes('--apply');

if (!EMAIL || !CODE) {
  console.error('Usage: node scripts/record-promo-redemption.cjs <email> <code> [--apply]');
  process.exit(1);
}

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
const app = getApps().length === 0 ? initializeApp({ credential: cert(sa), projectId: sa.project_id }) : getApps()[0];
const db = getFirestore(app);
const auth = getAuth(app);

(async () => {
  console.log(`\n${APPLY ? 'APPLYING' : 'DRY RUN'} — ${CODE} -> ${EMAIL}\n`);

  // Resolve the user. listUsers avoids the email-index lag seen right after a
  // delete/recreate of the same address.
  let user = null;
  let token;
  do {
    const res = await auth.listUsers(1000, token);
    for (const u of res.users) if (u.email && u.email.toLowerCase() === EMAIL) user = u;
    token = res.pageToken;
  } while (token && !user);

  if (!user) {
    console.error(`No auth account for ${EMAIL} — cannot attribute a redemption.`);
    process.exit(1);
  }
  const uid = user.uid;
  console.log(`user:  ${uid} (${user.email}, created ${user.metadata.creationTime})`);

  const promoRef = db.collection('promoCodes').doc(CODE);
  const promoDoc = await promoRef.get();
  if (!promoDoc.exists) {
    console.error(`Promo code ${CODE} does not exist.`);
    process.exit(1);
  }
  const promo = promoDoc.data();
  console.log(`promo: active=${promo.active} redemptions=${promo.currentRedemptions}/${promo.maxRedemptions} durationDays=${promo.durationDays}`);

  const redemptionRef = promoRef.collection('redemptions').doc(uid);
  if ((await redemptionRef.get()).exists) {
    console.log('\nAlready recorded for this user — nothing to do.');
    process.exit(0);
  }
  if (promo.maxRedemptions > 0 && promo.currentRedemptions >= promo.maxRedemptions) {
    console.error('\nCode is already fully redeemed by someone else — not recording.');
    process.exit(1);
  }

  const subDoc = await db.collection('subscriptions').doc(uid).get();
  const sub = subDoc.exists ? subDoc.data() : null;
  if (sub) {
    const end = sub.currentPeriodEnd && sub.currentPeriodEnd.toDate ? sub.currentPeriodEnd.toDate().toISOString() : sub.currentPeriodEnd;
    console.log(`sub:   status=${sub.status} plan=${sub.plan} currentPeriodEnd=${end} stripeSubscriptionId=${sub.stripeSubscriptionId || 'none'}`);
  } else {
    console.log('sub:   (no subscriptions doc)');
  }

  console.log('\nWould write:');
  console.log(`  promoCodes/${CODE}.currentRedemptions += 1`);
  console.log(`  promoCodes/${CODE}/redemptions/${uid}`);
  console.log(`  subscriptions/${uid}.promoCode = ${CODE}, .source = 'promo_code'`);

  if (!APPLY) {
    console.log('\nDry run only. Re-run with --apply to write.\n');
    process.exit(0);
  }

  const batch = db.batch();
  batch.update(promoRef, { currentRedemptions: FieldValue.increment(1) });
  batch.set(redemptionRef, {
    userId: uid,
    redeemedAt: new Date(),
    durationDays: promo.durationDays || 365,
    stripeSubscriptionId: (sub && sub.stripeSubscriptionId) || null,
    grantedManually: true,
    note: 'Trial extended directly in Stripe Dashboard; code honoured out-of-band.',
  });
  if (subDoc.exists) {
    batch.set(db.collection('subscriptions').doc(uid), { promoCode: CODE, source: 'promo_code' }, { merge: true });
  }
  await batch.commit();

  const after = await promoRef.get();
  console.log(`\nDone. ${CODE} now at ${after.data().currentRedemptions}/${after.data().maxRedemptions}.\n`);
  process.exit(0);
})().catch((e) => { console.error('FAILED:', e.message || e); process.exit(1); });
