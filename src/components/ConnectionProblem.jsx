
/** Shown when HearthOS can't be reached. It retries by itself, since a wall display may have nobody nearby. */
export default function ConnectionProblem({ onRetry }) {
  return (
    <div className="full-message" role="alert">
      <h1>Can't connect right now</h1>
      <p>Your family's information is safe. HearthOS will keep trying.</p>
      <button className="solid" onClick={onRetry}>Try again</button>
    </div>
  );
}
