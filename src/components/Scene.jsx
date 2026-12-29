import { sceneAt } from '../lib/look';

const still = window.matchMedia('(prefers-reduced-motion: reduce)');

/** What sits behind Home: a looping video, slow-moving color, or just the theme. */
export default function Scene({ id, now, children }) {
  const { video, colors, tone } = sceneAt(id, now);
  return (
    <div className="scene" data-tone={tone}>
      {video && <video key={video} src={`/videos/${video}.mp4`} poster={`/videos/${video}.webp`} autoPlay={!still.matches} loop muted playsInline />}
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
