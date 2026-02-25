const express = require('express');
const app = express();

app.get('/health', (req, res) => {
  res.json({ ok: true });
});

// Example additional endpoint
app.get('/hotels', (req, res) => {
  res.json([]);
});

const port = process.env.PORT || 8787;
app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
