#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/03f44c618661282c8530b531793ecdfb6d52415c3e31e163b8b8ccb22aeecdc3/contract';
import endContract from '../../snapshots/03f44c618661282c8530b531793ecdfb6d52415c3e31e163b8b8ccb22aeecdc3/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'public',
        table: 'apps',
        columns: [
          col('created_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('is_active', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('max_concurrency', 'int4', {
            notNull: true,
            default: lit(5),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('mock_mode', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('retry_profile', 'text', {
            notNull: true,
            default: lit('standard'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('timeout_ms', 'int4', {
            notNull: true,
            default: lit(5000),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('url', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'apps_mock_mode_check_c790aa9f',
            sql`"mock_mode" IN ('healthy', 'fail_500', 'slow_timeout')`,
          ),
          checkExpression(
            'apps_retry_profile_check_b2c0b94f',
            sql`"retry_profile" IN ('standard', 'demo')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'attempts',
        columns: [
          col('attempt_number', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('delivery_id', 'int8', { notNull: true, codecRef: { codecId: 'pg/int8@1' } }),
          col('duration_ms', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('error_message', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('error_type', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8@1' } }),
          col('response_body', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('started_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status_code', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('trigger', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'attempts_error_type_check_cf491cd1',
            sql`"error_type" IN ('timeout', 'connection_refused', 'http_5xx', 'http_4xx', 'network_error', 'blocked_address', 'worker_crash')`,
          ),
          checkExpression('attempts_trigger_check_8905a08e', sql`"trigger" IN ('auto', 'replay')`),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'deliveries',
        columns: [
          col('app_id', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('attempt_count', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('created_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('event_id', 'int8', { notNull: true, codecRef: { codecId: 'pg/int8@1' } }),
          col('id', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8@1' } }),
          col('last_error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('lease_token', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('locked_until', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('next_attempt_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('pending'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('trigger', 'text', {
            notNull: true,
            default: lit('auto'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'deliveries_status_check_df31acae',
            sql`"status" IN ('pending', 'delivering', 'delivered', 'dead')`,
          ),
          checkExpression(
            'deliveries_trigger_check_8905a08e',
            sql`"trigger" IN ('auto', 'replay')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'events',
        columns: [
          col('customer_ref', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('external_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('headers', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('id', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8@1' } }),
          col('raw_body', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('received_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('source_id', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'sources',
        columns: [
          col('created_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('signing_secret', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'deliveries',
        constraint: 'deliveries_event_id_app_id_key',
        columns: ['event_id', 'app_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'events',
        constraint: 'events_source_id_external_id_key',
        columns: ['source_id', 'external_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'sources',
        constraint: 'sources_slug_key',
        columns: ['slug'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'attempts',
        index: 'attempts_delivery_id_idx_37cce61e',
        columns: ['delivery_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'attempts',
        index: 'attempts_delivery_id_started_at_idx_1cd4f78e',
        columns: ['delivery_id', { name: 'started_at', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'attempts',
        index: 'attempts_started_at_idx_8cace53f',
        columns: [{ name: 'started_at', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'deliveries',
        index: 'deliveries_app_id_idx_1cf06460',
        columns: ['app_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'deliveries',
        index: 'deliveries_app_id_status_next_attempt_at_idx_d5c507b9',
        columns: ['app_id', 'status', 'next_attempt_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'deliveries',
        index: 'deliveries_event_id_idx_a0568112',
        columns: ['event_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'deliveries',
        index: 'deliveries_status_locked_until_idx_977dfac0',
        columns: ['status', 'locked_until'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'events',
        index: 'events_received_at_idx_b5e2e123',
        columns: [{ name: 'received_at', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'events',
        index: 'events_source_id_idx_b2d19e21',
        columns: ['source_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'attempts',
        foreignKey: {
          name: 'attempts_delivery_id_fkey',
          columns: ['delivery_id'],
          references: { schema: 'public', table: 'deliveries', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'deliveries',
        foreignKey: {
          name: 'deliveries_app_id_fkey',
          columns: ['app_id'],
          references: { schema: 'public', table: 'apps', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'deliveries',
        foreignKey: {
          name: 'deliveries_event_id_fkey',
          columns: ['event_id'],
          references: { schema: 'public', table: 'events', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'events',
        foreignKey: {
          name: 'events_source_id_fkey',
          columns: ['source_id'],
          references: { schema: 'public', table: 'sources', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
