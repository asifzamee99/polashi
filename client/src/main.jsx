import { Component } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/tiro-bangla/bengali.css';
import '@fontsource/tiro-bangla/latin.css';
import '@fontsource-variable/anek-bangla/wght.css';
import './styles.css';
import App from './App.jsx';

/** If a screen ever fails to draw, offer a reload. The seat is saved, so nothing is lost. */
class Recover extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="entry">
        <h1>This screen could not be drawn</h1>
        <p>Your seat and role are safe. Reload to carry on.</p>
        <button type="button" className="primary" onClick={() => location.reload()}>Reload</button>
      </main>
    );
  }
}

createRoot(document.getElementById('root')).render(
  <Recover>
    <App />
  </Recover>,
);
