import { useEffect, useState } from 'react';

const API_BASE = "http://localhost:8787"; // will be updated when deployed

function App() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetch(`${API_BASE}/health`)
      .then((res) => res.json())
      .then((data) => setHealth(data))
      .catch((err) => setHealth({ error: err.message }));
  }, []);

  return (
    <div>
      <h1>Hotel Booking Demo</h1>
      <p>API health: {health ? JSON.stringify(health) : 'loading...'}</p>
    </div>
  );
}

export default App;
