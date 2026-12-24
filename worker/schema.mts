import {sqliteTable,text,integer,primaryKey,index} from 'drizzle-orm/sqlite-core'

// No account information or individual artwork identifiers.
export const subjects=sqliteTable('pulse_participants',{
 key:text('visitor').primaryKey(),
 revision:integer('revision').notNull(),
 touched:text('touched').notNull(),
 withdrawn:integer('withdrawn').notNull()
},t=>[index('pulse_expiry').on(t.touched)])
export const visits=sqliteTable('pulse_days',{
 key:text('visitor').notNull(),
 date:text('date').notNull(),
 arm:text('arm').notNull(),
 data:text('metrics').notNull()
},t=>[primaryKey({columns:[t.key,t.date]}),index('pulse_window').on(t.date)])

// Private account storage is intentionally separate from the opt-in study.
export const vaults = sqliteTable('cloud_vaults', {
  owner: text('owner').primaryKey(),
  revision: integer('revision').notNull(),
  current: text('payload'),
  updated: integer('updated_at'),
  previous: text('prior_payload'),
  previousAt: integer('prior_at'),
})
