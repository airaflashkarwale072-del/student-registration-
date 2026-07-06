// frontend/src/App.jsx
import { useState, useEffect } from 'react';
import './App.css';

const API_URL = 'http://localhost:5000';

export default function App() {
  const [habits, setHabits] = useState([]);
  const [checkinsByHabit, setCheckinsByHabit] = useState({});
  const [newHabitName, setNewHabitName] = useState('');
  const [loading, setLoading] = useState(true);

  const refreshAll = async () => {
    try {
      const habitsRes = await fetch(`${API_URL}/habits`);
      const habitsData = await habitsRes.json();
      
      const checkinMap = {};
      await Promise.all(
        habitsData.map(async (habit) => {
          const res = await fetch(`${API_URL}/habits/${habit.id}/checkins`);
          if (res.ok) {
            checkinMap[habit.id] = await res.json();
          } else {
            checkinMap[habit.id] = [];
          }
        })
      );
      
      setHabits(habitsData);
      setCheckinsByHabit(checkinMap);
    } catch (error) {
      console.error("Failed fetching context metrics:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshAll();
  }, []);

  const handleAddHabit = async (e) => {
    e.preventDefault();
    if (!newHabitName.trim()) return;

    try {
      const res = await fetch(`${API_URL}/habits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newHabitName.trim() }),
      });
      if (res.ok) {
        setNewHabitName('');
        await refreshAll();
      }
    } catch (error) {
      console.error("Error creating habit record:", error);
    }
  };

  const handleCheckIn = async (habitId) => {
    try {
      const res = await fetch(`${API_URL}/habits/${habitId}/checkin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        await refreshAll();
      }
    } catch (error) {
      console.error("Error logging completion flag:", error);
    }
  };

  const handleDeleteHabit = async (habitId) => {
    try {
      const res = await fetch(`${API_URL}/habits/${habitId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await refreshAll();
      }
    } catch (error) {
      console.error("Error wiping selected habit profile:", error);
    }
  };

  const getRecentSevenDays = () => {
    const days = [];
    const tzOffset = (new Date()).getTimezoneOffset() * 60000;
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.now() - tzOffset);
      d.setDate(d.getDate() - i);
      days.push({
        dateStr: d.toISOString().split('T')[0],
        dayNum: d.getDate(),
      });
    }
    return days;
  };

  const modernSevenDays = getRecentSevenDays();

  const tzOffset = (new Date()).getTimezoneOffset() * 60000;
  const todayISOString = new Date(Date.now() - tzOffset).toISOString().split('T')[0];

  return (
    <div className="container">
      <h1>🔥 Habit Tracker</h1>

      <div className="new-habit-card">
        <form onSubmit={handleAddHabit} className="new-habit-form">
          <input
            type="text"
            placeholder="e.g. Drink 2L water"
            value={newHabitName}
            onChange={(e) => setNewHabitName(e.target.value)}
          />
          <button type="submit">Add Habit</button>
        </form>
      </div>

      <div className="habits-section">
        {loading ? (
          <p className="status-msg">Loading your habits...</p>
        ) : habits.length === 0 ? (
          <p className="status-msg">No habits yet. Add one above to get started!</p>
        ) : (
          habits.map((habit) => {
            const historyDates = checkinsByHabit[habit.id] || [];
            const isCheckedInToday = historyDates.includes(todayISOString);

            return (
              <div key={habit.id} className="habit-card">
                <h3>{habit.name}</h3>
                
                <p className={`streak-text ${habit.streak > 0 ? 'active-streak' : ''}`}>
                  {habit.streak > 0 ? `🔥 ${habit.streak} day streak` : 'No streak yet — check in today!'}
                </p>

                <div className="card-actions">
                  {isCheckedInToday ? (
                    <button className="checkin-btn checked" disabled>
                      ✅ Checked in today
                    </button>
                  ) : (
                    <button className="checkin-btn" onClick={() => handleCheckIn(habit.id)}>
                      Check In
                    </button>
                  )}
                </div>

                <div className="history-grid">
                  {modernSevenDays.map((day) => {
                    const isDone = historyDates.includes(day.dateStr);
                    return (
                      <div
                        key={day.dateStr}
                        className={`history-box ${isDone ? 'done' : 'not-done'}`}
                        title={day.dateStr}
                      >
                        {day.dayNum}
                      </div>
                    );
                  })}
                </div>

                <button className="delete-btn" onClick={() => handleDeleteHabit(habit.id)}>
                  Delete Habit
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}