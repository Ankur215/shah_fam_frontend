// AI features: answers from Claude, built only from the family's own travel
// records. Facts from the records and outside suggestions are always shown
// apart, and the person is told what is sent before they ask.
import { useState } from 'react';
import { travelApi } from './travelApi';

export const AI_PRIVACY_NOTE = 'Your question and the travel records you can see (not photos, booking references or amounts spent) '
  + 'are sent to Anthropic’s Claude to answer it.';

const EXAMPLES = [
  'Where did we eat the best Italian food?',
  'Which hotel did we stay at during our Gatlinburg trip?',
  'What restaurants did we visit in Asheville?',
  'Which was our highest-rated restaurant?',
  'What places did we visit during Thanksgiving 2026?',
  'Show all restaurants where we ordered Indian food.',
];

export function AiResult({ result, onOpenRecord, suggestionsTitle = 'Ideas — not from your records' }) {
  if (!result) return null;
  return <div className="tx-ai-result" aria-live="polite">
    {result.answer && <p className="tx-ai-answer">{result.answer}</p>}
    {result.fromRecords.length > 0 && <section className="tx-ai-block" aria-label="From your memories">
      <h4><span aria-hidden="true">📖</span> From your memories</h4>
      <ul>{result.fromRecords.map((item, index) => <li key={index}>
        {item.text}
        {item.refs.length > 0 && <span className="tx-ai-refs">
          {item.refs.map((ref) => <button type="button" key={`${ref.type}-${ref.id}`} className="tx-chip tx-chip-button"
            onClick={() => onOpenRecord(ref)}>{ref.type === 'trip' ? '🧳' : '🍽'} {ref.name}</button>)}
        </span>}
      </li>)}</ul>
    </section>}
    {result.suggestions.length > 0 && <section className="tx-ai-block tx-ai-suggestions" aria-label={suggestionsTitle}>
      <h4><span aria-hidden="true">💡</span> {suggestionsTitle}</h4>
      <ul>{result.suggestions.map((item, index) => <li key={index}>{item}</li>)}</ul>
    </section>}
    <p className="tx-help">Written by AI ({result.model}) from your records — check anything important against the trip or restaurant itself.</p>
  </div>;
}

function useAi() {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(request) {
    setBusy(true);
    setError('');
    try {
      setResult(await request());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return { result, busy, error, run, reset: () => setResult(null) };
}

// "Ask your memories" plus restaurant insights and recommendations.
export function AiPanel({ enabled, onOpenRecord }) {
  const [question, setQuestion] = useState('');
  const ask = useAi();
  const [mode, setMode] = useState(null);

  if (!enabled) {
    return <section className="card-panel tx-ai" aria-labelledby="tx-ai-heading">
      <h3 id="tx-ai-heading">Ask your memories</h3>
      <p className="tx-help">AI features are not turned on for this family space. An administrator can enable them by adding an
        Anthropic API key to the server settings (ANTHROPIC_API_KEY). Search above still finds anything you’ve written.</p>
    </section>;
  }

  function submit(event, text = question) {
    event?.preventDefault();
    if (!text.trim()) return;
    setQuestion(text);
    setMode('ask');
    ask.run(() => travelApi.aiAsk(text.trim()));
  }

  return <section className="card-panel tx-ai" aria-labelledby="tx-ai-heading">
    <h3 id="tx-ai-heading"><span aria-hidden="true">✨</span> Ask your memories</h3>
    <form className="tx-ai-form" onSubmit={submit}>
      <input value={question} maxLength={500} onChange={(event) => setQuestion(event.target.value)}
        aria-label="Ask a question about your travels" placeholder="Where did we eat the best Italian food?" />
      <button type="submit" className="primary-button" disabled={ask.busy || !question.trim()}>
        {ask.busy && mode === 'ask' ? 'Thinking…' : 'Ask'}</button>
    </form>
    <div className="tx-chips tx-ai-examples" role="group" aria-label="Example questions">
      {EXAMPLES.map((example) => <button type="button" key={example} className="tx-chip tx-chip-button" disabled={ask.busy}
        onClick={() => submit(null, example)}>{example}</button>)}
    </div>
    <div className="tx-row-actions">
      <button type="button" className="secondary-button" disabled={ask.busy}
        onClick={() => { setMode('restaurants'); ask.run(travelApi.aiRestaurantInsights); }}>
        {ask.busy && mode === 'restaurants' ? 'Looking at your meals…' : '🍽 Restaurant insights'}</button>
      <button type="button" className="secondary-button" disabled={ask.busy}
        onClick={() => { setMode('recommendations'); ask.run(travelApi.aiRecommendations); }}>
        {ask.busy && mode === 'recommendations' ? 'Finding ideas…' : '🧭 Recommendations'}</button>
    </div>
    <p className="tx-help">{AI_PRIVACY_NOTE}</p>
    {ask.error && <p className="tx-error" role="alert">{ask.error}</p>}
    {!ask.busy && <AiResult result={ask.result} onOpenRecord={onOpenRecord}
      suggestionsTitle={mode === 'recommendations' ? 'Suggestions — places you haven’t been' : undefined} />}
  </section>;
}

export function TripSummaryPanel({ trip, canEdit, onSave }) {
  const summary = useAi();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  return <section className="card-panel tx-ai tx-no-print" aria-labelledby="tx-ai-trip-heading">
    <div className="card-panel-head">
      <h3 id="tx-ai-trip-heading"><span aria-hidden="true">✨</span> AI trip summary</h3>
      <button type="button" className="secondary-button" disabled={summary.busy}
        onClick={() => summary.run(() => travelApi.aiTripSummary(trip.id))}>
        {summary.busy ? 'Writing…' : summary.result ? 'Write again' : 'Write a summary'}</button>
    </div>
    {!summary.result && !summary.busy && <p className="tx-help">Turns this trip’s days, places, meals and notes into a short story. {AI_PRIVACY_NOTE}</p>}
    {summary.error && <p className="tx-error" role="alert">{summary.error}</p>}
    {!summary.busy && <AiResult result={summary.result} onOpenRecord={() => {}} />}
    {summary.result && canEdit && <button type="button" className="secondary-button" disabled={saving}
      onClick={async () => {
        setSaving(true);
        setSaveError('');
        try {
          await onSave(summary.result.answer);
          summary.reset();
        } catch (err) {
          setSaveError(`Could not save the summary. ${err.message}`);
        } finally {
          setSaving(false);
        }
      }}>
      {trip.summary ? 'Replace the trip summary with this' : 'Save as the trip summary'}</button>}
    {saveError && <p className="tx-error" role="alert">{saveError}</p>}
  </section>;
}
