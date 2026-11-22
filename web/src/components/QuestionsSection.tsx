import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../lib/ApiContext';
import { ApiError, type Question } from '../lib/api';
import { Icon } from './Icon';
import { useRefresh } from '../lib/useRefresh';
import type { AlertItem } from '../lib/alerts';
import { AlertContent } from './RecentAlerts';
import { PendingLabel, Skeleton } from './Skeleton';

export function QuestionsSection({ onChange, hideWhenEmpty = false, excludeId }: {
  onChange?: (questions: Question[] | null) => void;
  hideWhenEmpty?: boolean;
  excludeId?: string | null;
}) {
  const api = useApi();
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      const result = await api.questions();
      setQuestions(result.questions.filter((q) => q.status === 'pending' && Date.parse(q.expires_at) > Date.now()));
      setError('');
    } catch { setError('Could not refresh questions. Reconnecting…'); }
  }, [api]);
  useRefresh(refresh);
  useEffect(() => { onChange?.(error ? null : questions); }, [questions, error, onChange]);
  const visible = questions?.filter((q) => q.question_id !== excludeId);
  if (hideWhenEmpty && visible?.length === 0 && !error) return null;
  return (
    <section className="card questions-card" aria-label="Pending questions" aria-busy={questions === null && !error}>
      <div className="section-heading">
        <div><h2>Pending questions</h2><p className="muted small">A quick decision keeps things moving.</p></div>
        {visible !== undefined && <span className="count">{visible.length}</span>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {questions === null ? !error && <Skeleton label="Loading questions…" variant="list" /> : questions.length === 0 ? (
        <div className="empty-state"><span className="empty-icon"><Icon name="check" /></span><strong>No questions waiting for an answer.</strong><p className="muted small">When an agent needs your input, it will appear here.</p></div>
      ) : (
        <ul className="alerts">
          {visible?.map((q) => (
            <li key={q.question_id}>
              <div className="event-meta"><strong>{q.agent}</strong><span className="muted">on {q.host}</span></div>
              <Link className="question-link" to={`/?alert=${encodeURIComponent(q.question_id)}`}><span>{q.prompt}</span><Icon name="arrow" /></Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function QuestionDetail({ id, onClosed, fallbackAlert, isRead = false }: {
  id: string;
  onClosed?: (id: string) => void;
  fallbackAlert?: AlertItem;
  isRead?: boolean;
}) {
  const api = useApi();
  const formId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => { sectionRef.current?.focus(); }, [id]);
  const [question, setQuestion] = useState<Question | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [selected, setSelected] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const refresh = useCallback(async () => {
    try {
      const next = await api.question(id);
      setQuestion((prev) => prev && prev.status !== 'pending' && next.status === 'pending' ? prev : next);
      setUnavailable(false);
      setLoadError('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setUnavailable(true);
      else setLoadError('Could not refresh this question. Your draft is kept; please retry.');
    }
  }, [api, id]);
  useRefresh(refresh);

  const open = question?.status === 'pending' && Date.parse(question.expires_at) > Date.now();
  useEffect(() => {
    if (question && !open) onClosed?.(id);
  }, [question, open, id, onClosed]);
  const custom = question?.options.length === 0 || selected === 'text';
  const valid = custom ? !!text.trim() && Array.from(text).length <= 4000 : !!selected;
  const submit = async () => {
    if (!open || !valid || sending) return;
    setSending(true);
    setError('');
    try {
      const next = await api.answerQuestion(id, custom ? { text } : { option_id: selected.slice(7) });
      setQuestion(next);
      window.dispatchEvent(new Event('aw:refresh'));
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409
        ? 'This question is closed or was answered on another device.'
        : 'Answer was not confirmed. Your draft is kept; please retry.');
      void refresh();
    } finally { setSending(false); }
  };

  return (
    <section className="card question" aria-label="Question details" ref={sectionRef} tabIndex={-1} aria-busy={!question && !unavailable && !loadError}>
      <p className="eyebrow">{open ? 'YOUR INPUT IS NEEDED' : 'QUESTION UPDATE'}</p>
      <h2>Question</h2>
      {(error || loadError) && <p role="alert" className="error">{error || loadError}</p>}
      {unavailable ? <>
        {fallbackAlert && <AlertContent alert={fallbackAlert} />}
        <p>No mobile reply is available for this alert. It may be notification-only or no longer available.</p>
        {fallbackAlert && !isRead && onClosed && <button onClick={() => onClosed(id)}>Mark read</button>}
      </> : !question ? (
        !loadError && <Skeleton label="Loading question details…" variant="question" />
      ) : (
        <>
          <p className="muted"><strong>{question.agent}</strong> on {question.host}</p>
          <p className="question-prompt">{question.prompt}</p>
          <p className="small muted">Answer by {new Date(question.expires_at).toLocaleString()}</p>
          {open ? (
            <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
              <fieldset disabled={sending}>
                <legend>Your answer</legend>
                {question.options.map((option) => (
                  <label className="question-option" key={option.id}>
                    <input type="radio" name={formId} value={option.id} checked={selected === `option:${option.id}`}
                      onChange={() => setSelected(`option:${option.id}`)} />
                    <span>{option.label}</span>
                  </label>
                ))}
                {question.allow_text && question.options.length > 0 && (
                  <label className="question-option">
                    <input type="radio" name={formId} checked={selected === 'text'} onChange={() => setSelected('text')} />
                    <span>Write a reply</span>
                  </label>
                )}
                {question.allow_text && custom && (
                  <div>
                    <label htmlFor={`${formId}-text`}>Your reply</label>
                    <textarea id={`${formId}-text`} value={text} rows={4} maxLength={8000} aria-describedby={`${formId}-count`}
                      onChange={(e) => setText(e.target.value)} />
                    <span id={`${formId}-count`} className="small muted">{Array.from(text).length}/4000 characters</span>
                  </div>
                )}
                <button className="primary" type="submit" disabled={!valid || sending} aria-busy={sending}><PendingLabel pending={sending} label="Submitting…">Submit answer</PendingLabel></button>
              </fieldset>
            </form>
          ) : (
            <div role="status">
              {question.status === 'answered' ? (
                <>
                  <p>{question.received_at ? 'Retrieved by Snitch' : 'Answer saved—waiting for Snitch'}</p>
                  <p className="question-prompt">{question.answer && ('text' in question.answer ? question.answer.text : question.answer.label)}</p>
                </>
              ) : <p>{question.status === 'cancelled' ? 'Question cancelled.' : 'Question expired.'}</p>}
            </div>
          )}
        </>
      )}
      <p><Link to="/">Back to Home</Link></p>
    </section>
  );
}
