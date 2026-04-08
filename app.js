// app.js
// CodeCraftHub - Simple REST API for managing courses stored in a JSON file
// Requirements implemented:
// - Express REST API with CRUD for /api/courses
// - Data stored in courses.json (auto-created if missing)
// - Fields: id (auto-increment starting at 1), name, description, target_date (YYYY-MM-DD), status, created_at
// - Validation and error handling for missing fields, not-found, invalid status, and file IO errors
// - Port 5000

const express = require('express');
const fs = require('fs').promises;
const path = require('path');

const app = express();
const PORT = 5000;

// Path to the JSON data file
const DATA_FILE = path.join(__dirname, 'courses.json');

// Allowed status values
const ALLOWED_STATUS = ['Not Started', 'In Progress', 'Completed'];

// Ensure the data file exists; if not, create it with an empty array
async function ensureDataFile() {
  try {
    await fs.access(DATA_FILE);
  } catch {
    // Create directory if needed and initialize file with an empty array
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.writeFile(DATA_FILE, '[]', 'utf8');
  }
}

// Read all courses from the JSON file
async function readCourses() {
  await ensureDataFile();
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const data = JSON.parse(raw);
    // Ensure it's an array
    return Array.isArray(data) ? data : [];
  } catch (err) {
    // If JSON is corrupted or unreadable, treat as empty (during learning)
    console.error('Error reading courses.json:', err);
    return [];
  }
}

// Write the full course array back to the JSON file
async function writeCourses(courses) {
  await ensureDataFile();
  await fs.writeFile(DATA_FILE, JSON.stringify(courses, null, 2), 'utf8');
}

// Validate date format YYYY-MM-DD and ensure it's a real date
function isValidDateYYYYMMDD(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);

  // Basic range checks
  if (month < 1 || month > 12) return false;
  if (day < 1) return false;

  // Create date object (note: month is 0-based in JS Date)
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() + 1 !== month ||
    d.getUTCDate() !== day
  ) {
    return false;
  }
  return true;
}

// Validate a course payload
// If requireAll is true, all required fields must be present
function validateCoursePayload(payload, requireAll = true) {
  const errors = [];

  if (requireAll) {
    if (!payload.name) errors.push('name is required');
    if (!payload.description) errors.push('description is required');
    if (!payload.target_date) errors.push('target_date is required');
    if (!payload.status) errors.push('status is required');
  }

  if (payload.name !== undefined && typeof payload.name !== 'string') {
    errors.push('name must be a string');
  }
  if (payload.description !== undefined && typeof payload.description !== 'string') {
    errors.push('description must be a string');
  }
  if (payload.target_date !== undefined && !isValidDateYYYYMMDD(payload.target_date)) {
    errors.push('target_date must be in format YYYY-MM-DD');
  }
  if (payload.status !== undefined && !ALLOWED_STATUS.includes(payload.status)) {
    errors.push(`status must be one of: ${ALLOWED_STATUS.join(', ')}`);
  }

  return errors;
}

// Get the next auto-incremented id (starts at 1)
function getNextId(courses) {
  if (!Array.isArray(courses) || courses.length === 0) return 1;
  const maxId = courses.reduce((max, c) => (typeof c.id === 'number' && c.id > max ? c.id : max), 0);
  return maxId + 1;
}

// Middleware to parse JSON bodies
app.use(express.json());

// Optional root endpoint for quick health/check
app.get('/', (req, res) => {
  res.json({ message: 'CodeCraftHub API - Course management' });
});

// Create (POST) a new course
// POST /api/courses
app.post('/api/courses', async (req, res) => {
  const { name, description, target_date, status } = req.body;

  // Validate required fields
  const errors = validateCoursePayload({ name, description, target_date, status }, true);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  // Persist to JSON file
  try {
    const courses = await readCourses();
    const newCourse = {
      id: getNextId(courses),
      name,
      description,
      target_date,
      status,
      created_at: new Date().toISOString()
    };
    courses.push(newCourse);
    await writeCourses(courses);
    return res.status(201).json(newCourse);
  } catch (err) {
    console.error('Error creating course:', err);
    return res.status(500).json({ error: 'Failed to create course (server error)' });
  }
});

// Read all courses
// GET /api/courses
app.get('/api/courses', async (req, res) => {
  try {
    const courses = await readCourses();
    res.json(courses);
  } catch (err) {
    console.error('Error reading courses:', err);
    res.status(500).json({ error: 'Failed to read courses (server error)' });
  }
});

// Read a specific course by id
// GET /api/courses/:id
app.get('/api/courses/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Invalid id parameter' });
  }

  try {
    const courses = await readCourses();
    const course = courses.find(c => c.id === id);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    res.json(course);
  } catch (err) {
    console.error('Error fetching course:', err);
    res.status(500).json({ error: 'Failed to read course (server error)' });
  }
});

// Update a course (full update)
// PUT /api/courses/:id
app.put('/api/courses/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Invalid id parameter' });
  }

  const { name, description, target_date, status } = req.body;
  const errors = validateCoursePayload({ name, description, target_date, status }, true);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    const courses = await readCourses();
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Course not found' });
    }

    // Preserve created_at; update other fields
    const existing = courses[idx];
    const updatedCourse = {
      id,
      name,
      description,
      target_date,
      status,
      created_at: existing.created_at
    };

    courses[idx] = updatedCourse;
    await writeCourses(courses);
    res.json(updatedCourse);
  } catch (err) {
    console.error('Error updating course:', err);
    res.status(500).json({ error: 'Failed to update course (server error)' });
  }
});

// Delete a course
// DELETE /api/courses/:id
app.delete('/api/courses/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Invalid id parameter' });
  }

  try {
    const courses = await readCourses();
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Course not found' });
    }

    // Remove the course
    courses.splice(idx, 1);
    await writeCourses(courses);
    // 204 No Content on successful deletion
    res.status(204).send();
  } catch (err) {
    console.error('Error deleting course:', err);
    res.status(500).json({ error: 'Failed to delete course (server error)' });
  }
});

// Optional: catch-all 404 for undefined routes under /api
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Start the server
app.listen(PORT, () => {
  console.log(`CodeCraftHub API is running on http://localhost:${PORT}`);
});