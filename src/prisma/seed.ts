import 'dotenv/config';
import { createDb } from './db.ts';

const baseUrl = process.env['APP_URL'] ?? 'http://localhost:3000';

function isLocal(url: string | undefined) {
  return !url || ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
}

// The default secrets are public in this repo, so anyone could sign fake events with them.
if (!isLocal(process.env['DATABASE_URL']) || !isLocal(baseUrl)) {
  const missing = [
    'STRIPE_WEBHOOK_SECRET',
    'SHOPIFY_WEBHOOK_SECRET',
    'GITHUB_WEBHOOK_SECRET',
  ].filter((name) => !process.env[name] || process.env[name]?.startsWith('whsec_dev_'));
  if (isLocal(baseUrl)) missing.unshift('APP_URL');
  if (missing.length) {
    console.error(`Not seeding a live site. Set real values for: ${missing.join(', ')}`);
    process.exit(1);
  }
}

const sources = [
  {
    slug: 'stripe',
    name: 'Stripe',
    signing_secret: process.env['STRIPE_WEBHOOK_SECRET'] || 'whsec_dev_stripe',
  },
  {
    slug: 'shopify',
    name: 'Shopify',
    signing_secret: process.env['SHOPIFY_WEBHOOK_SECRET'] || 'whsec_dev_shopify',
  },
  {
    slug: 'github',
    name: 'GitHub',
    signing_secret: process.env['GITHUB_WEBHOOK_SECRET'] || 'whsec_dev_github',
  },
] as const;

const apps = [
  {
    name: 'Orders App',
    is_active: true,
    timeout_ms: 5000,
    max_concurrency: 5,
    retry_profile: 'demo' as const,
    mock_mode: 'healthy' as const,
  },
  {
    name: 'Analytics & Notifications App',
    is_active: true,
    timeout_ms: 5000,
    max_concurrency: 5,
    retry_profile: 'demo' as const,
    mock_mode: 'healthy' as const,
  },
] as const;

const db = createDb();

try {
  for (const source of sources) {
    const existing = await db.orm.public.Source.where({ slug: source.slug }).first();
    if (existing) {
      await db.orm.public.Source.where({ id: existing.id }).updateFirst({
        name: source.name,
        signing_secret: source.signing_secret,
      });
    } else {
      await db.orm.public.Source.create(source);
    }
  }

  // By position, because someone may have renamed one.
  const demoApps = (await db.orm.public.Apps.orderBy((app) => app.id.asc()).all()).filter(
    ({ mock_mode }) => mock_mode !== null,
  );
  for (const [i, app] of apps.entries()) {
    const { id } =
      demoApps[i] ??
      (await db.orm.public.Apps.create({ ...app, url: baseUrl }));
    await db.orm.public.Apps.where({ id }).updateFirst({
      ...app,
      url: new URL(`/api/mock-apps/${id}`, baseUrl).href,
    });
  }

  console.log(`Seeded ${sources.length} sources and ${apps.length} demo apps.`);
} finally {
  await db.close();
}
