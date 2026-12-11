require('dotenv').config();

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const Database = require('better-sqlite3');
const { Client, GatewayIntentBits, ChannelType, EmbedBuilder } = require('discord.js');

const {
  DISCORD_BOT_TOKEN,
  DISCORD_FORUM_CHANNEL_ID,
  INGEST_SECRET,
  PORT = '3000',
  DATABASE_PATH = './data/peepeedef.sqlite'
} = process.env;

if (!DISCORD_BOT_TOKEN || !DISCORD_FORUM_CHANNEL_ID || !INGEST_SECRET) {
  throw new Error('Missing DISCORD_BOT_TOKEN, DISCORD_FORUM_CHANNEL_ID or INGEST_SECRET.');
}
if (INGEST_SECRET.length < 32) {
  throw new Error('INGEST_SECRET must contain at least 32 characters.');
}

const dbPath = path.resolve(DATABASE_PATH);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS player_threads (
    world TEXT NOT NULL,
    player_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    thread_id TEXT NOT NULL,
    starter_message_id TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (world, player_id)
  );
`);

const app = express();
app.use(express.json({ limit: '256kb' }));

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

function safeText(value, max = 100) {
  return String(value ?? '').replace(/[\r\n\t]/g, ' ').trim().slice(0, max) || 'Nieznane';
}

function auth(req, res, next) {
  const supplied = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(supplied);
  const b = Buffer.from(INGEST_SECRET);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

function normalizeAttacks(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 500).map((item) => ({
    id: safeText(item.id, 100),
    attacker: safeText(item.attacker, 80),
    source: safeText(item.source, 120),
    sourceCoords: safeText(item.sourceCoords, 20),
    targetName: safeText(item.targetName, 100),
    targetCoords: safeText(item.targetCoords, 20),
    arrival: safeText(item.arrival, 80)
  })).filter(x => x.id !== 'Nieznane' && x.targetCoords !== 'Nieznane');
}

function buildReport(playerName, world, attacks) {
  const groups = new Map();
  for (const attack of attacks) {
    const key = attack.targetCoords;
    if (!groups.has(key)) groups.set(key, { name: attack.targetName, coords: key, attacks: [] });
    groups.get(key).attacks.push(attack);
  }

  const lines = [...groups.values()]
    .sort((a, b) => b.attacks.length - a.attacks.length)
    .map(group => {
      const arrivals = group.attacks.map(a => a.arrival).filter(x => x !== 'Nieznane');
      return {
        name: group.name,
        coords: group.coords,
        count: group.attacks.length,
        earliest: arrivals[0] || 'brak danych',
        latest: arrivals[arrivals.length - 1] || 'brak danych',
        attackers: [...new Set(group.attacks.map(a => a.attacker))].slice(0, 8)
      };
    });

  const description = lines.length
    ? lines.map(g => [
        '**' + g.name + ' (' + g.coords + ') — ' + g.count + ' ataków**',
        'Dotarcie: ' + g.earliest + (g.latest !== g.earliest ? ' – ' + g.latest : ''),
        'Napastnicy: ' + g.attackers.join(', ')
      ].join('\n')).join('\n\n')
    : 'Brak aktualnie wykrytych nadchodzących ataków.';

  const embed = new EmbedBuilder()
    .setTitle('Raport nadchodzących ataków — ' + playerName)
    .setDescription(description.slice(0, 4000))
    .setColor(attacks.length ? 0xD64545 : 0x3BA55D)
    .addFields(
      { name: 'Świat', value: world, inline: true },
      { name: 'Łącznie ataków', value: String(attacks.length), inline: true },
      { name: 'Wiosek docelowych', value: String(groups.size), inline: true }
    )
    .setFooter({ text: 'Peepeedef • aktualizacja automatyczna' })
    .setTimestamp(new Date());

  return embed;
}

async function getOrCreatePlayerThread(world, playerId, playerName) {
  const row = db.prepare(
    'SELECT * FROM player_threads WHERE world = ? AND player_id = ?'
  ).get(world, playerId);

  const forum = await client.channels.fetch(DISCORD_FORUM_CHANNEL_ID);
  if (!forum || forum.type !== ChannelType.GuildForum) {
    throw new Error('DISCORD_FORUM_CHANNEL_ID must point to a Discord Forum channel.');
  }

  if (row) {
    try {
      const thread = await client.channels.fetch(row.thread_id);
      if (thread && !thread.archived) return { thread, row };
      if (thread?.archived) await thread.setArchived(false);
      if (thread) return { thread, row };
    } catch (_) {
      // The thread was deleted or is no longer accessible; recreate it below.
    }
  }

  const created = await forum.threads.create({
    name: (playerName + ' • ' + world).slice(0, 100),
    message: { embeds: [buildReport(playerName, world, [])] },
    reason: 'Automatyczny wątek raportów Peepeedef'
  });
  const starter = await created.fetchStarterMessage();
  db.prepare(`
    INSERT INTO player_threads (world, player_id, player_name, thread_id, starter_message_id, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(world, player_id) DO UPDATE SET
      player_name=excluded.player_name,
      thread_id=excluded.thread_id,
      starter_message_id=excluded.starter_message_id,
      updated_at=excluded.updated_at
  `).run(world, playerId, playerName, created.id, starter.id, Date.now());

  return {
    thread: created,
    row: { thread_id: created.id, starter_message_id: starter.id }
  };
}

app.get('/health', (_req, res) => res.json({ ok: true }));

app.post('/api/report', auth, async (req, res) => {
  try {
    const world = safeText(req.body?.world, 80);
    const playerId = safeText(req.body?.playerId, 100);
    const playerName = safeText(req.body?.playerName, 80);
    if (world === 'Nieznane' || playerId === 'Nieznane' || playerName === 'Nieznane') {
      return res.status(400).json({ error: 'world, playerId and playerName are required.' });
    }

    const attacks = normalizeAttacks(req.body?.attacks);
    const { thread, row } = await getOrCreatePlayerThread(world, playerId, playerName);
    const message = await thread.messages.fetch(row.starter_message_id);
    await message.edit({ embeds: [buildReport(playerName, world, attacks)] });

    db.prepare('UPDATE player_threads SET player_name = ?, updated_at = ? WHERE world = ? AND player_id = ?')
      .run(playerName, Date.now(), world, playerId);

    res.json({ ok: true, threadId: thread.id, attackCount: attacks.length });
  } catch (error) {
    console.error('Report processing failed:', error);
    res.status(500).json({ error: 'Could not update Discord report.' });
  }
});

client.once('ready', () => {
  console.log('Peepeedef Discord coordinator ready as ' + client.user.tag);
  app.listen(Number(PORT), '0.0.0.0', () => console.log('HTTP API listening on ' + PORT));
});

client.login(DISCORD_BOT_TOKEN);
