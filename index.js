// backend/index.js
const express = require('express');
const cors = require('cors');
const Database = require('better-sqlite3');

const app = express();
app.use(cors());
app.use(express.json());

const db = new Database('data.db');

// Defines the core habits tracking metadata and creation timestamps.
db.prepare(`
  CREATE TABLE IF NOT EXISTS habits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )
`).run();

// Tracks historical user completions with daily isolation unique constraints.
db.prepare(`
  CREATE TABLE IF NOT EXISTS checkins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    checked_at TEXT NOT NULL,
    UNIQUE(habit_id, date)
  )
`).run();

/**
 * Calculates current streak tracking backwards chronologically from today.
 * If neither today nor yesterday has a record, the streak is 0.
 * If today is missing but yesterday is present, the streak remains active from yesterday.
 */
function calculateStreak(habitId) {
  const checkins = db.prepare('SELECT date FROM checkins WHERE habit_id = ? ORDER BY date DESC').all(habitId);
  if (checkins.length === 0) return 0;

  const uniqueDates = new Set(checkins.map(c => c.date));
  
  const tzOffset = (new Date()).getTimezoneOffset() * 60000;
  let current = new Date(Date.now() - tzOffset);
  let todayStr = current.toISOString().split('T')[0];
  
  current.setDate(current.getDate() - 1);
  let yesterdayStr = current.toISOString().split('T')[0];

  if (!uniqueDates.has(todayStr) && !uniqueDates.has(yesterdayStr)) {
    return 0;
  }

  let streak = 0;
  let checkDate = uniqueDates.has(todayStr) ? new Date(Date.now() - tzOffset) : current;

  while (true) {
    let dateStr = checkDate.toISOString().split('T')[0];
    if (uniqueDates.has(dateStr)) {
      streak++;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      break;
    }
  }

  return streak;
}

// ROUTE A — POST /habits: Appends a new trackable objective.
app.post('/habits', (req, res) => {
  const { name } = req.body;
  if (!name || name.trim() === '') {
    return res.status(400).json({ error: "name is required" });
  }

  const cleanName = name.trim();
  const createdAt = new Date().toISOString();
  
  const info = db.prepare('INSERT INTO habits (name, created_at) VALUES (?, ?)').run(cleanName, createdAt);
  
  res.status(201).json({
    id: info.lastInsertRowid,
    name: cleanName,
    created_at: createdAt,
    streak: 0
  });
});

// ROUTE B — GET /habits: Aggregates list records with computed real-time streaks.
app.get('/habits', (req, res) => {
  const habits = db.prepare('SELECT * FROM habits ORDER BY created_at ASC').all();
  const updatedHabits = habits.map(habit => ({
    ...habit,
    streak: calculateStreak(habit.id)
  }));
  res.status(200).json(updatedHabits);
});

// ROUTE C — POST /habits/:id/checkin: Confirms daily completion logs for targeted habit.
app.post('/habits/:id/checkin', (req, res) => {
  const { id } = req.params;
  let { date } = req.body;

  if (!date) {
    const tzOffset = (new Date()).getTimezoneOffset() * 60000;
    date = new Date(Date.now() - tzOffset).toISOString().split('T')[0];
  }

  const habit = db.prepare('SELECT id FROM habits WHERE id = ?').get(id);
  if (!habit) {
    return res.status(404).json({ error: "Habit not found" });
  }

  try {
    db.prepare('INSERT INTO checkins (habit_id, date, checked_at) VALUES (?, ?, ?)').run(
      id,
      date,
      new Date().toISOString()
    );
    
    const currentStreak = calculateStreak(id);
    res.status(201).json({
      habit_id: parseInt(id),
      date: date,
      checked_at: new Date().toISOString(),
      streak: currentStreak
    });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' || err.message.includes('UNIQUE')) {
      return res.status(409).json({ error: "Already checked in for this date" });
    }
    res.status(500).json({ error: "Internal server error" });
  }
});

// ROUTE D — GET /habits/:id/checkins: Returns standalone historic string list.
app.get('/habits/:id/checkins', (req, res) => {
  const { id } = req.params;
  const habit = db.prepare('SELECT id FROM habits WHERE id = ?').get(id);
  if (!habit) {
    return res.status(404).json({ error: "Habit not found" });
  }

  const rows = db.prepare('SELECT date FROM checkins WHERE habit_id = ? ORDER BY date DESC').all(id);
  const dates = rows.map(row => row.date);
  res.status(200).json(dates);
});

// ROUTE E — DELETE /habits/:id/checkin/:date: Rollback mistake submission tags.
app.delete('/habits/:id/checkin/:date', (req, res) => {
  const { id, date } = req.params;
  db.prepare('DELETE FROM checkins WHERE habit_id = ? AND date = ?').run(id, date);
  res.status(200).json({ message: "Checkin removed" });
});

// ROUTE F — DELETE /habits/:id: Wipes clean both references and target entity context.
app.delete('/habits/:id', (req, res) => {
  const { id } = req.params;
  db.prepare('DELETE FROM checkins WHERE habit_id = ?').run(id);
  db.prepare('DELETE FROM habits WHERE id = ?').run(id);
  res.status(200).json({ message: `Habit ${id} and its checkins deleted` });
});

app.listen(5000, () => {
  console.log("Server running on http://localhost:5000");
});