import { useState } from 'react';
import { sceneAt, videoFile } from '../lib/look';

const still = window.matchMedia('(prefers-reduced-motion: reduce)');

/** What sits behind Home: a looping video, slow-moving color, or just the theme. */
export default function Scene({ id, now, children }) {
  const [largeFailed, setLargeFailed] = useState(false);
  const { video, large, colors, tone } = sceneAt(id, now);
  const { width, height } = window.screen;
  const file = videoFile({ video, large: large && !largeFailed }, width * window.devicePixelRatio, height * window.devicePixelRatio);
  return (
    <div className="scene" data-tone={tone}>
      {video && <video key={file} src={file} poster={`/videos/${video}.webp`} autoPlay={!still.matches} loop muted playsInline onError={() => { if (large) setLargeFailed(true); }} />}
      {colors && (
        <div className="soft-scene" aria-hidden="true" style={{ '--base': colors[0], '--a': colors[1], '--b': colors[2], '--c': colors[3] }}>
          <i></i><i></i><i></i>
        </div>
      )}
      {video && <div className="scene-shade"></div>}
      <div className="scene-content">{children}</div>
    </div>
  );
}
