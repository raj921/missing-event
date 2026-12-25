import 'dotenv/config';
import { createDb } from './db.ts';

const sources = [
  {
    slug: 'stripe',
    name: 'Stripe',
    signing_secret: process.env['STRIPE_WEBHOOK_SECRET'] ?? 'whsec_dev_stripe',
  },
  {
    slug: 'shopify',
    name: 'Shopify',
    signing_secret: process.env['SHOPIFY_WEBHOOK_SECRET'] ?? 'whsec_dev_shopify',
  },
  {
    slug: 'github',
    name: 'GitHub',
    signing_secret: process.env['GITHUB_WEBHOOK_SECRET'] ?? 'whsec_dev_github',
  },
] as const;

const baseUrl = process.env['APP_URL'] ?? 'http://localhost:3000';

const apps = [
  {
    name: 'Orders App',
    url: `${baseUrl}/api/mock/orders`,
    is_active: true,
    timeout_ms: 5000,
    max_concurrency: 5,
    retry_profile: 'demo' as const,
    mock_mode: 'healthy' as const,
  },
  {
    name: 'Analytics & Notifications App',
    url: `${baseUrl}/api/mock/analytics`,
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

  for (const app of apps) {
    const existing = await db.orm.public.Apps.where({ name: app.name }).first();
    if (existing) {
      await db.orm.public.Apps.where({ id: existing.id }).updateFirst({
        url: app.url,
        is_active: app.is_active,
        timeout_ms: app.timeout_ms,
        max_concurrency: app.max_concurrency,
        retry_profile: app.retry_profile,
        mock_mode: app.mock_mode,
      });
    } else {
      await db.orm.public.Apps.create(app);
    }
  }

  console.log(`Seeded ${sources.length} sources and ${apps.length} demo apps.`);
} finally {
  await db.close();
}
