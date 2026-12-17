import React from 'react';
// MapLibre's stylesheet first, Tailwind after: the map container is placed
// with Tailwind classes (absolute inset-0) and MapLibre's own .maplibregl-map
// rule sets position:relative. Whichever loads last wins, and with MapLibre
// last the map collapsed to zero height. (The CDN set-up had them in this order.)
import 'maplibre-gl/dist/maplibre-gl.css';
import './tailwind.css';
import ReactDOM from 'react-dom/client';
import App from './App';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
