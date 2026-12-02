import React, { useState, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import {
    Sparkles,
    MessageCircle,
    Zap,
    Send,
    Loader2,
    AlertTriangle,
    Database,
    CheckCircle2,
    Check,
    ChevronDown,
} from 'lucide-react';
import api from '@/utils/api';
import AIMarkdown from '@/components/ui/AIMarkdown';
import {
    AI_QUOTA_COPY,
    aiQuotaMessage,
    apiErrorMessage,
    canUseAI,
    isAiQuotaExhausted,
    PLAN_GATE_COPY,
    UPGRADE_HREF,
} from '@/utils/plan';
import { invalidateUserProfile, useUserProfile } from '@/hooks/useUserProfile';
import { savedInterpretationKey } from '@/hooks/useSavedInterpretation';
import { useThresholds } from '@/contexts/ComparisonSelectionContext';
import { streamAgentAnswer, type AgentToolCall } from '@/utils/agentStream';
import { describeSource, describeStep, detectLanguage } from '@/utils/agentSources';
import { cn } from '@/lib/cn';
import { SUPPORT_EMAIL } from '@/lib/contact';

interface AIInterpretationPanelProps {
    datasetId: string;
    comparisonName: string;
}

interface ChatMessage {
    /** Unique in the panel: the answer being streamed is updated through it. */
    id: number;
    role: 'user' | 'assistant';
    content: string;
    timestamp: Date;
    /** Every tool the agent called for this answer, in order; the same lookup can repeat. */
    sources?: AgentToolCall[];
    /** What the agent is doing while the answer streams. */
    step?: string;
    /** The answer is still arriving. */
    streaming?: boolean;
    /** Answered by the plain `/ask` route, which calls no tool: the answer has no sources. */
    basic?: boolean;
    /** The stream was cut before the answer was finished and checked: the text shown is partial. */
    incomplete?: boolean;
    /**
     * Set on a question asked in this panel, and on its answer: the dataset and the comparison it
     * is about (`chatScope`). History that arrives late keeps them, after itself.
     */
    askedAbout?: string;
}

/** Which dataset and comparison a question is about, unambiguously. */
const chatScope = (datasetId: string, comparisonName: string): string =>
    JSON.stringify([datasetId, comparisonName]);

interface InterpretationData {
    interpretation: string;
    cached: boolean;
    generated_at: string;
    model: string;
    summary: {
        deg_up: number;
        deg_down: number;
        top_pathways_count: number;
        top_genes_count: number;
    };
}

interface AIStatus {
    available: boolean;
    current_model: string;
}

interface ConversationItem {
    question: string;
    answer: string;
    created_at: string;
    /** The agent's tool calls; `[]` for an answer without any (or from the plain `/ask`). */
    sources?: AgentToolCall[] | null;
}

// `detail` is no longer read through this type: it is a string on most errors
// but a structured object on some (the AI-cap 429, account-state errors), and
// `apiErrorMessage` reads both where a cast printed "[object Object]".
interface ApiError {
    response?: {
        status?: number;
    };
}


/** Hauteur de la lecture repliée : la carte IA tient à côté du coup d'œil, sans défiler. */
const COLLAPSED_REM = 20;
const COLLAPSED_PX = COLLAPSED_REM * 16;

/** `useLayoutEffect` au navigateur (mesure avant la peinture), `useEffect` au serveur. */
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * La lecture, repliée à `COLLAPSED_REM` quand elle est plus longue, avec un fondu en bas et de quoi
 * la déplier. Le dépliage anime `max-height` jusqu'à la hauteur mesurée du texte : un geste du
 * lecteur, ponctuel, et rien ne bouge sans lui. Repliée, la lecture reste entière pour un lecteur
 * d'écran (le texte n'est que rogné à l'écran). Sans mesure possible (jsdom), tout est montré.
 */
function ClampedReading({ text }: { text: string }) {
    const [expanded, setExpanded] = useState(false);
    const [fullHeight, setFullHeight] = useState<number | null>(null);
    const innerRef = useRef<HTMLDivElement>(null);
    const wrapperRef = useRef<HTMLDivElement>(null);
    const regionId = useId();

    useIsoLayoutEffect(() => {
        const el = innerRef.current;
        if (!el) return;
        const measure = () => setFullHeight(el.scrollHeight);
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [text]);

    // Une marge d'une ligne et demie : replier pour cacher trois mots ne sert à rien.
    const overflows = fullHeight !== null && fullHeight > COLLAPSED_PX + 24;
    const maxHeight = !overflows ? undefined : expanded ? fullHeight : `${COLLAPSED_REM}rem`;

    // Replier une lecture qu'on a lue en défilant ferait fuir la page sous le lecteur : on le ramène
    // au début du texte, s'il est passé sous les barres du haut.
    const toggle = () => {
        if (expanded) {
            const wrapper = wrapperRef.current;
            // La marge de défilement du bloc est la hauteur des barres collées : en dessous, on ne voit
            // plus le début du texte.
            const covered = wrapper ? parseFloat(getComputedStyle(wrapper).scrollMarginTop) || 0 : 0;
            if (wrapper && wrapper.getBoundingClientRect().top < covered) wrapper.scrollIntoView({ block: 'start' });
        }
        setExpanded((v) => !v);
    };

    return (
        <div ref={wrapperRef} className="scroll-mt-[calc(var(--sticky-top)+5rem)]">
            <div
                id={regionId}
                className="relative overflow-hidden transition-[max-height] duration-300 ease-out motion-reduce:transition-none"
                style={{ maxHeight }}
            >
                <div ref={innerRef}>
                    <AIMarkdown text={text} className="text-primary" />
                </div>
                {overflows && (
                    <div
                        aria-hidden
                        className={cn(
                            'pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-surface to-transparent transition-opacity duration-300',
                            expanded ? 'opacity-0' : 'opacity-100',
                        )}
                    />
                )}
            </div>
            {overflows && (
                <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={regionId}
                    onClick={toggle}
                    className="mt-2 inline-flex items-center gap-1 rounded-control px-2 py-1 -ml-2 text-body-sm font-medium text-ai hover:bg-hover"
                >
                    {expanded ? 'Show less' : 'Read the full interpretation'}
                    <ChevronDown
                        className={cn('h-4 w-4 transition-transform duration-200', expanded && 'rotate-180')}
                        aria-hidden
                    />
                </button>
            )}
        </div>
    );
}

/** What a question gets when no answer came: the words the box used before the agent. */
const ANSWER_ERROR =
    "Sorry, I couldn't answer your question. The AI service may be starting up — please try again.";
/** What a question refused by the API's validation (422) gets: too long, or not a question. */
const QUESTION_INVALID = 'Your question is too long or invalid.';
/** What an answer stopped before any text says (Stop, or the page moved to another comparison). */
const STOPPED_TEXT = 'Stopped.';
/** The longest question the agent's route takes (`AskStreamIn.question`, 2000 characters). */
const QUESTION_MAX_LENGTH = 2000;
/**
 * What the backend streams when the model wrote nothing (`chat_agent.py`): no answer, neither kept
 * nor charged by the backend, so none here either.
 */
const NO_RESPONSE_PLACEHOLDER = '(no response generated)';
/** The step line while the model is asked: before a tool call, and again once one returned. */
const THINKING_STEP = 'Thinking…';
/** The step line once the agent writes its answer (`status: generating`). */
const WRITING_STEP = 'Writing the answer…';
/**
 * The step line when nothing came after `thinking` for `COLD_START_MS`: the AI service scales to
 * zero, and its cold start keeps the first question after a pause silent for about three minutes.
 */
const COLD_START_STEP =
    'Starting the AI service — the first question after a pause can take up to 3 minutes…';
const COLD_START_MS = 20_000;
/** How close to its bottom the reader must be for the Q&A box to follow what arrives. */
const FOLLOW_SLACK_PX = 48;

const isNearBottom = (box: HTMLElement): boolean =>
    box.scrollHeight - box.scrollTop - box.clientHeight <= FOLLOW_SLACK_PX;

/**
 * The page's thresholds as the agent's route accepts them (`PageThresholds`: 0 < padj ≤ 1,
 * 0 ≤ log2FC ≤ 10). The page keeps a hand-edited log2FC above 10, which the route would refuse
 * with a 422, and the whole question with it: the value is brought back within the bounds.
 */
function agentThresholds({ padj, logfc }: { padj: number; logfc: number }): { padj: number; logfc: number } {
    return {
        padj: Math.min(Math.max(padj, Number.MIN_VALUE), 1),
        logfc: Math.min(Math.max(logfc, 0), 10),
    };
}

/** Status of an API error: axios's `response.status`, or the `status` of a refused stream. */
function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null) return undefined;
    const { response, status } = err as { response?: { status?: unknown }; status?: unknown };
    const value = response?.status ?? status;
    return typeof value === 'number' ? value : undefined;
}

/** Why a question got no answer: the AI cap, the plan, or the API's own words. */
function answerErrorText(err: unknown): string {
    // Checked before the 403: the AI cap is a 429 of its own (see generateInterpretation).
    if (isAiQuotaExhausted(err)) return `**${AI_QUOTA_COPY.title}.** ${aiQuotaMessage(err)}`;
    if (errorStatus(err) === 403) return `${PLAN_GATE_COPY.ai} Visit ${UPGRADE_HREF} to upgrade.`;
    // FastAPI's validation detail is a list the reader cannot use, and no sign of a cold start.
    if (errorStatus(err) === 422) return QUESTION_INVALID;
    return apiErrorMessage(err) ?? ANSWER_ERROR;
}

/**
 * An answer whose stream is over: no step line, no spinner, and never an empty bubble. Without
 * any text (or with only the backend's placeholder for none), `emptyText` stands in for it, and
 * the sources go with the answer they would back. With text, `cut` says it stopped short: the
 * text is kept, marked incomplete.
 */
function settled(
    message: ChatMessage,
    { emptyText = ANSWER_ERROR, cut = false }: { emptyText?: string; cut?: boolean } = {}
): ChatMessage {
    const done = { ...message, streaming: false, step: undefined };
    const text = message.content.trim();
    if (!text || text === NO_RESPONSE_PLACEHOLDER) return { ...done, content: emptyText, sources: [] };
    return cut ? { ...done, incomplete: true } : done;
}

/**
 * The sources of an answer, one line per label: two lookups that read the same are one source.
 * The labels cut long names short, so the full names go in a tooltip, when they say more.
 */
function sourceEntries(sources: AgentToolCall[]): Array<{ label: string; title?: string }> {
    const fullNames = new Map<string, Set<string>>();
    for (const call of sources) {
        const label = describeSource(call);
        const names = fullNames.get(label) ?? new Set<string>();
        names.add(describeSource(call, { fullNames: true }));
        fullNames.set(label, names);
    }
    return Array.from(fullNames, ([label, names]) => {
        const full = Array.from(names);
        return { label, title: full.length === 1 && full[0] === label ? undefined : full.join('\n') };
    });
}

/** "Sources (n)" under an answer of the agent, folded until asked for. */
function AnswerSources({ sources }: { sources: AgentToolCall[] }) {
    const [open, setOpen] = useState(false);
    const listId = useId();
    const entries = useMemo(() => sourceEntries(sources), [sources]);
    if (entries.length === 0) return null;

    return (
        <div className="mt-2">
            <button
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => setOpen((v) => !v)}
                className="-ml-2 inline-flex items-center gap-1 rounded-control px-2 py-1 text-caption font-medium text-ai hover:bg-hover"
            >
                Sources ({entries.length})
                <ChevronDown
                    className={cn('h-3.5 w-3.5 transition-transform duration-200', open && 'rotate-180')}
                    aria-hidden
                />
            </button>
            <ul id={listId} hidden={!open} className="mt-1 space-y-1 text-caption" style={{ color: 'var(--text-secondary)' }}>
                {entries.map(({ label, title }) => (
                    <li key={label} title={title} className="flex items-start gap-2">
                        <Database className="mt-1 h-3 w-3 flex-shrink-0" aria-hidden />
                        <span className="break-words">{label}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** Ce qui tient la place pendant qu'on lit le statut et le profil : la carte ne saute pas. */
function ReadingSkeleton() {
    return (
        <div aria-hidden className="space-y-3 py-1">
            {['w-full', 'w-11/12', 'w-full', 'w-3/4', 'w-5/6', 'w-2/3'].map((width, index) => (
                <div key={index} className={cn('h-3 animate-pulse rounded-pill bg-surface-2', width)} />
            ))}
        </div>
    );
}

export default function AIInterpretationPanel({ datasetId, comparisonName }: AIInterpretationPanelProps) {
    const [data, setData] = useState<InterpretationData | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [errorType, setErrorType] = useState<'plan' | 'quota' | 'generic' | null>(null);
    const queryClient = useQueryClient();
    const [aiStatus, setAiStatus] = useState<AIStatus | null>(null);
    // Shared query: the page's other profile readers reuse this one request.
    const { data: userProfile } = useUserProfile();

    // Chat Q&A states
    const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
    const [userQuestion, setUserQuestion] = useState('');
    const [chatLoading, setChatLoading] = useState(false);
    const [showChat, setShowChat] = useState(false);
    // The agent reads the data at the page's thresholds.
    const thresholds = useThresholds();
    // The question being answered, to abandon it; null once its answer is settled.
    const answerAbort = useRef<AbortController | null>(null);
    const messageIds = useRef(0);
    // The scrolling box of the Q&A, and whether it follows what arrives at its bottom: on until the
    // reader scrolls up, back on when they return to the bottom, open the box or ask a question.
    const messagesBox = useRef<HTMLDivElement>(null);
    const followBottom = useRef(true);

    /**
     * Abandons the answer being streamed, if any: the agent stops and nothing more is written into
     * it. What it showed stays, marked incomplete; an answer that had shown nothing says it was
     * stopped. An abandoned answer does not refresh the AI counters (see askQuestion's `finally`).
     */
    const stopAnswer = useCallback(() => {
        answerAbort.current?.abort();
        answerAbort.current = null;
        setChatMessages((prev) =>
            prev.map((m) => (m.streaming ? settled(m, { emptyText: STOPPED_TEXT, cut: true }) : m))
        );
        setChatLoading(false);
    }, []);

    // Another comparison, or leaving the page, abandons the answer being streamed: the agent stops,
    // the box takes questions again, and nothing is written into a panel that moved on or is gone.
    useEffect(() => () => stopAnswer(), [datasetId, comparisonName, stopAnswer]);

    // The box keeps its bottom in view while the reader is there: the box as it opens, a new
    // question, its step line and the answer as it streams. A reader who scrolled up is left there.
    useIsoLayoutEffect(() => {
        const box = messagesBox.current;
        if (box && followBottom.current) box.scrollTop = box.scrollHeight;
    }, [chatMessages, showChat]);

    // Check AI availability on mount
    useEffect(() => {
        const checkStatus = async () => {
            try {
                const response = await api.get('/datasets/ai/status');
                setAiStatus(response.data);
            } catch (err) {
                console.error('Failed to check AI status:', err);
            }
        };
        checkStatus();
    }, []);

    // Load conversation history on mount
    useEffect(() => {
        // A history that arrives after the comparison changed, or after unmount, is not this one.
        let cancelled = false;
        const scope = chatScope(datasetId, comparisonName);
        const loadHistory = async () => {
            try {
                const response = await api.get(
                    `/datasets/${datasetId}/comparisons/${encodeURIComponent(comparisonName)}/conversations`
                );
                if (cancelled) return;

                if (Array.isArray(response.data?.conversations)) {
                    const conversations = response.data.conversations as ConversationItem[];
                    const loadedMessages: ChatMessage[] = conversations.map((conv) => [
                        {
                            id: ++messageIds.current,
                            role: 'user' as const,
                            content: conv.question,
                            timestamp: new Date(conv.created_at)
                        },
                        {
                            id: ++messageIds.current,
                            role: 'assistant' as const,
                            content: conv.answer,
                            timestamp: new Date(conv.created_at),
                            sources: Array.isArray(conv.sources) ? conv.sources : []
                        }
                    ]).flat();

                    // A question asked here before the history arrived stays, after it; what was
                    // asked about another comparison goes.
                    setChatMessages(prev => [
                        ...loadedMessages,
                        ...prev.filter((m) => m.askedAbout === scope),
                    ]);
                }
            } catch (err) {
                console.error('Failed to load conversation history:', err);
            }
        };

        if (datasetId && comparisonName) {
            loadHistory();
        }
        return () => {
            cancelled = true;
        };
    }, [datasetId, comparisonName]);

    // Load existing interpretation on mount — READ-ONLY (never triggers generation).
    // Generation happens only when the user clicks "Generate" (see generateInterpretation).
    useEffect(() => {
        const loadInterpretation = async () => {
            try {
                const response = await api.get(
                    `/datasets/${datasetId}/comparisons/${encodeURIComponent(comparisonName)}/interpretation`
                );

                if (response.data && response.data.interpretation) {
                    setData(response.data);
                } else {
                    setData(null);
                }
            } catch (err) {
                console.error('Failed to load interpretation:', err);
            }
        };

        if (datasetId && comparisonName) {
            loadInterpretation();
        }
    }, [datasetId, comparisonName]);

    const generateInterpretation = async (forceRegenerate: boolean = false) => {
        setLoading(true);
        setError(null);
        setErrorType(null);

        try {
            const response = await api.post(
                `/datasets/${datasetId}/comparisons/${encodeURIComponent(comparisonName)}/interpret`,
                null,
                {
                    params: {
                        force_regenerate: forceRegenerate,
                        language: 'en'
                    }
                }
            );

            setData(response.data);
            // A real LLM call consumed one AI request: refresh the counters.
            invalidateUserProfile(queryClient);
            // The reading page's answer 4 reads the saved text: it must see this one.
            queryClient.invalidateQueries({
                queryKey: savedInterpretationKey(datasetId, comparisonName),
            });
        } catch (err: unknown) {
            console.error('AI interpretation error:', err);
            const status = (err as ApiError).response?.status;

            // Checked before the 403 branch: the AI cap is a 429 of its own, and
            // the plan copy would send a demo account — which has the plan — to
            // an upgrade that cannot help.
            if (isAiQuotaExhausted(err)) {
                setError(aiQuotaMessage(err));
                setErrorType('quota');
            } else if (status === 403) {
                setError(PLAN_GATE_COPY.ai);
                setErrorType('plan');
            } else {
                setError(
                    apiErrorMessage(err) ||
                    "Error generating interpretation. The AI service may be starting up — please try again."
                );
                setErrorType('generic');
            }
        } finally {
            setLoading(false);
        }
    };

    /**
     * Asks the reading agent and streams its answer into the bubble under the question: the step
     * it is at, the draft text, then the text checked against the data, which replaces the draft.
     * A comparison the agent does not reach (404) is answered by the plain `/ask`, without sources.
     */
    const askQuestion = async () => {
        const question = userQuestion.trim();
        if (!question || chatLoading) return;

        // One request per question: a new one abandons the one before.
        answerAbort.current?.abort();
        const controller = new AbortController();
        answerAbort.current = controller;
        const questionId = ++messageIds.current;
        const answerId = ++messageIds.current;
        const askedAbout = chatScope(datasetId, comparisonName);

        // The question and its answer appear at the bottom of the box: it is brought into view.
        followBottom.current = true;
        setChatMessages(prev => [
            ...prev.map((m) => (m.streaming ? settled(m, { cut: true }) : m)),
            { id: questionId, role: 'user', content: question, timestamp: new Date(), askedAbout },
            {
                id: answerId,
                role: 'assistant',
                content: '',
                timestamp: new Date(),
                sources: [],
                streaming: true,
                askedAbout,
            },
        ]);
        setUserQuestion('');
        setChatLoading(true);

        // Writes into this question's answer, unless the question was abandoned.
        const updateAnswer = (change: (answer: ChatMessage) => ChatMessage) => {
            if (controller.signal.aborted) return;
            setChatMessages(prev => prev.map((m) => (m.id === answerId ? change(m) : m)));
        };

        // Whether the checked text arrived: an answer without `done` but checked is whole.
        let checked = false;

        // The first question after a pause wakes the AI service up: minutes of silence after the
        // first `thinking`. Past COLD_START_MS without any other event, the step line says so; the
        // first event past `thinking` ends the wait, and puts the line back to what the agent does.
        let serviceUp = false;
        let coldStartShown = false;
        const coldStart = setTimeout(() => {
            coldStartShown = true;
            updateAnswer((m) => ({ ...m, step: COLD_START_STEP }));
        }, COLD_START_MS);
        controller.signal.addEventListener('abort', () => clearTimeout(coldStart), { once: true });
        const awake = () => {
            if (serviceUp) return;
            serviceUp = true;
            clearTimeout(coldStart);
            if (coldStartShown) updateAnswer((m) => ({ ...m, step: undefined }));
        };

        // The lookup just announced, until the next event tells how it went. The backend announces
        // a tool call before running it, and a recoverable error right after it means it failed
        // (unknown tool, invalid arguments, a failure in the tool): the backend leaves it out of the
        // sources it keeps, and so does the answer here.
        let lookupPending = false;

        try {
            const { completed } = await streamAgentAnswer(
                datasetId,
                comparisonName,
                {
                    question,
                    thresholds: agentThresholds(thresholds),
                    language: detectLanguage(question),
                },
                {
                    onStatus: (phase) => {
                        lookupPending = false;
                        if (phase === 'thinking') {
                            // Asked again once a lookup returned: no longer at that lookup. Before
                            // the service is up, the line stays (Thinking, or the cold start).
                            if (serviceUp) updateAnswer((m) => ({ ...m, step: undefined }));
                            return;
                        }
                        awake();
                        if (phase === 'generating') updateAnswer((m) => ({ ...m, step: WRITING_STEP }));
                    },
                    onToolCall: (call) => {
                        awake();
                        lookupPending = true;
                        updateAnswer((m) => ({
                            ...m,
                            sources: [...(m.sources ?? []), call],
                            step: describeStep(call),
                        }));
                    },
                    onToken: (text) => {
                        awake();
                        lookupPending = false;
                        updateAnswer((m) => ({ ...m, content: m.content + text }));
                    },
                    onGrounded: (text) => {
                        awake();
                        lookupPending = false;
                        checked = true;
                        updateAnswer((m) => ({ ...m, content: text }));
                    },
                    onError: (_message, recoverable) => {
                        awake();
                        const failedLookup = recoverable && lookupPending;
                        lookupPending = false;
                        if (!recoverable) return;
                        // The agent goes on: it asks the model again.
                        updateAnswer((m) => ({
                            ...m,
                            step: undefined,
                            sources: failedLookup ? (m.sources ?? []).slice(0, -1) : m.sources,
                        }));
                    },
                },
                controller.signal
            );
            // With or without `done`, what came is kept; cut before `done` and before the check,
            // it is marked incomplete. No text at all is an error.
            updateAnswer((m) => settled(m, { cut: !completed && !checked }));
        } catch (err: unknown) {
            if (controller.signal.aborted) return; // our own cancel
            if (errorStatus(err) === 404) {
                try {
                    const response = await api.post(
                        `/datasets/${datasetId}/comparisons/${encodeURIComponent(comparisonName)}/ask`,
                        {
                            question,
                            context: data?.interpretation || ''
                        }
                    );
                    const answer: unknown = response.data?.answer;
                    const text = typeof answer === 'string' ? answer : '';
                    updateAnswer((m) =>
                        settled({ ...m, content: text, sources: [], basic: text.trim() !== '' })
                    );
                } catch (fallbackErr: unknown) {
                    if (controller.signal.aborted) return;
                    console.error('AI chat error:', fallbackErr);
                    updateAnswer((m) =>
                        settled({ ...m, content: '' }, { emptyText: answerErrorText(fallbackErr) })
                    );
                }
            } else {
                console.error('AI chat error:', err);
                // A stream cut after some text keeps it, marked incomplete; a refused question says why.
                updateAnswer((m) => settled(m, { emptyText: answerErrorText(err), cut: true }));
            }
        } finally {
            clearTimeout(coldStart);
            if (!controller.signal.aborted) {
                // An answer, even a failed one, may have used an AI request: refresh the counters.
                invalidateUserProfile(queryClient);
            }
            if (answerAbort.current === controller) {
                answerAbort.current = null;
                setChatLoading(false);
            }
        }
    };

    if (!aiStatus || !userProfile) {
        return <ReadingSkeleton />;
    }

    // Show upgrade notice for users whose plan has no AI access (see utils/plan.ts)
    if (!canUseAI(userProfile)) {
        const perks = [
            'Automated biological interpretation of DEG results',
            'Interactive Q&A about your analysis results',
            'Pathway enrichment insights and gene function summaries',
            'Powered by Gemma 4, a state-of-the-art open model',
        ];
        return (
            <div>
                <div className="flex items-start gap-4">
                    <div
                        className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-card"
                        style={{ background: 'var(--sl-purple-light)', color: 'var(--sl-purple)' }}
                    >
                        <Sparkles className="h-6 w-6" />
                    </div>
                    <div className="flex-1">
                        <h3 className="mb-2 text-title" style={{ color: 'var(--text-primary)' }}>
                            AI Biological Interpretation
                        </h3>
                        <p className="mb-4 text-body-sm" style={{ color: 'var(--text-secondary)' }}>
                            Get instant AI-powered insights and biological interpretation of your differential expression results.
                            This feature uses advanced language models to analyze your data and provide meaningful scientific explanations.
                        </p>

                        <div
                            className="mb-4 rounded-card border p-4"
                            style={{ background: 'var(--surface-raised)', borderColor: 'var(--border)' }}
                        >
                            <h4
                                className="mb-2 flex items-center gap-2 text-body-sm font-semibold"
                                style={{ color: 'var(--text-primary)' }}
                            >
                                <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--sl-purple)' }} />
                                {PLAN_GATE_COPY.aiAvailableWith}:
                            </h4>
                            <ul className="space-y-2 text-body-sm" style={{ color: 'var(--text-secondary)' }}>
                                {perks.map((perk) => (
                                    <li key={perk} className="flex items-start gap-2">
                                        <Check
                                            className="mt-1 h-4 w-4 flex-shrink-0"
                                            style={{ color: 'var(--sl-teal)' }}
                                        />
                                        <span>{perk}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <div className="flex items-center gap-3">
                            <Link
                                href={UPGRADE_HREF}
                                className="inline-flex items-center gap-2 rounded-control px-5 py-2.5 text-body-sm font-semibold text-on-accent shadow-sm transition-colors"
                                style={{ background: 'var(--sl-purple)' }}
                            >
                                <Zap className="h-4 w-4" />
                                View Plans →
                            </Link>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (!aiStatus.available) {
        return (
            <div
                className="rounded-card border p-4"
                style={{ background: 'var(--sl-amber-light, rgba(245,158,11,0.10))', borderColor: 'rgba(245,158,11,0.35)' }}
            >
                <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-1 h-5 w-5 flex-shrink-0 text-warning" aria-hidden />
                    <div className="flex-1">
                        <h3 className="mb-2 text-body-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                            AI interpretation temporarily unavailable
                        </h3>
                        <p className="text-body-sm" style={{ color: 'var(--text-secondary)' }}>
                            The AI service is currently unreachable. This is usually transient —
                            please try again in a moment. If it persists, contact support.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            {/* Toolbar : qui a écrit, et ce qu'on peut lui demander. Le titre de la carte est la question. */}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-caption font-medium text-ai">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden />
                    AI Biological Interpretation
                </p>
                {data && !loading && (
                    <button
                        onClick={() => {
                            // The box opens on its latest messages, the question box under them.
                            if (!showChat) followBottom.current = true;
                            setShowChat(!showChat);
                        }}
                        aria-expanded={showChat}
                        className="inline-flex items-center gap-2 rounded-control border px-3 py-1.5 text-body-sm font-medium transition-colors hover:bg-[var(--hover-overlay)]"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                        <MessageCircle className="h-4 w-4" />
                        {showChat ? 'Hide Q&A' : 'Ask a Question'}
                    </button>
                )}
            </div>

            {/* Pas encore de lecture : on dit ce qu'elle sera et ce qu'elle coûte, et on la propose. */}
            {!data && !loading && (
                <div className="flex flex-col items-start gap-3 rounded-card border border-dashed border-ai/30 p-5">
                    <p className="text-body font-semibold text-primary">No interpretation yet</p>
                    <p className="max-w-prose text-body-sm text-secondary">
                        The model reads the genes and the processes that move here, and writes what they mean
                        biologically. Writing it uses one AI request.
                    </p>
                    <button
                        onClick={() => generateInterpretation(false)}
                        className="inline-flex items-center gap-2 rounded-control px-4 py-2 text-body-sm font-medium text-on-accent transition-colors"
                        style={{ background: 'var(--sl-purple)' }}
                    >
                        <Sparkles className="h-4 w-4" />
                        Generate Interpretation
                    </button>
                </div>
            )}

            {/* Loading State */}
            {loading && (
                <div role="status" className="space-y-3">
                    <div className="inline-flex items-center gap-2 text-ai">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span className="text-body-sm font-medium">Analysis in progress by {aiStatus.current_model}...</span>
                    </div>
                    <p className="text-caption" style={{ color: 'var(--text-muted)' }}>
                        This can take up to a few minutes on the first run
                    </p>
                    <ReadingSkeleton />
                </div>
            )}
            {/* Error State */}
            {error && errorType === 'plan' && (
                <div className="rounded-card border p-4" style={{ background: 'var(--sl-purple-light)', borderColor: 'var(--border)' }}>
                    <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-1 h-5 w-5 flex-shrink-0" style={{ color: 'var(--sl-purple)' }} />
                        <div className="flex-1">
                            <p className="text-body-sm font-semibold" style={{ color: 'var(--sl-purple-dark)' }}>Plan Required</p>
                            <p className="mt-1 text-body-sm" style={{ color: 'var(--text-secondary)' }}>{error}</p>
                            <div className="mt-3">
                                <Link
                                    href={UPGRADE_HREF}
                                    className="inline-flex items-center gap-1 rounded-control px-4 py-2 text-body-sm font-semibold text-on-accent transition-colors"
                                    style={{ background: 'var(--sl-purple)' }}
                                >
                                    View Plans →
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {error && errorType === 'quota' && (
                <div
                    className="rounded-card border p-4"
                    style={{
                        background: 'color-mix(in srgb, var(--dc-amber) 10%, var(--surface-raised))',
                        borderColor: 'color-mix(in srgb, var(--dc-amber) 35%, transparent)',
                    }}
                >
                    <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-1 h-5 w-5 flex-shrink-0" style={{ color: 'var(--dc-amber)' }} />
                        <div className="flex-1">
                            <p className="text-body-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                                {AI_QUOTA_COPY.title}
                            </p>
                            <p className="mt-1 text-body-sm" style={{ color: 'var(--text-secondary)' }}>{error}</p>
                        </div>
                    </div>
                </div>
            )}
            {error && errorType === 'generic' && (
                <div className="rounded-card border p-4" style={{ background: 'var(--sl-red-light)', borderColor: 'var(--sl-red-muted)' }}>
                    <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-1 h-5 w-5 flex-shrink-0" style={{ color: 'var(--sl-red)' }} />
                        <div className="flex-1">
                            <p className="text-body-sm font-semibold" style={{ color: 'var(--sl-red-dark)' }}>Error</p>
                            <p className="mt-1 text-body-sm" style={{ color: 'var(--text-secondary)' }}>{error}</p>
                            {/* Inference runs on a remote GPU service, so an out-of-memory
                                error is on our side and the user cannot fix it locally. The
                                former hint (raise Docker RAM) dated from local Ollama. */}
                            {/memory/i.test(error) && (
                                <div
                                    className="mt-2 rounded-control p-2 text-caption"
                                    style={{ background: 'var(--sl-red-light)', color: 'var(--sl-red-dark)' }}
                                >
                                    The AI service is under heavy load. Please try again in a few minutes.
                                    If it keeps happening, contact{' '}
                                    <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">{SUPPORT_EMAIL}</a>.
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Interpretation Content : la lecture arrive en fondu, repliée si elle est longue. */}
            {data && !loading && (
                <div className="animate-fade-in">
                    <ClampedReading text={data.interpretation} />

                    {/* Chat Q&A Section */}
                    {showChat && (
                        <div
                            className="mt-4 rounded-card border"
                            style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                        >
                            <div
                                className="border-b p-3"
                                style={{ background: 'var(--sl-purple-light)', borderColor: 'var(--border)' }}
                            >
                                <h4 className="flex items-center gap-2 text-body-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                                    <MessageCircle className="h-4 w-4" style={{ color: 'var(--sl-purple)' }} />
                                    Questions & Answers
                                </h4>
                                <p className="mt-1 text-caption" style={{ color: 'var(--text-secondary)' }}>Ask your questions about this analysis</p>
                            </div>

                            {/* Chat Messages */}
                            <div
                                ref={messagesBox}
                                data-testid="qa-messages"
                                onScroll={(e) => {
                                    followBottom.current = isNearBottom(e.currentTarget);
                                }}
                                className="max-h-96 space-y-3 overflow-y-auto p-4"
                            >
                                {chatMessages.length === 0 && (
                                    <div className="py-8 text-center text-body-sm" style={{ color: 'var(--text-muted)' }}>
                                        <MessageCircle className="mx-auto mb-2 h-12 w-12" style={{ color: 'var(--border-strong)' }} />
                                        Ask your first question below
                                    </div>
                                )}
                                {chatMessages.map((msg) => (
                                    <div key={msg.id} className={cn(
                                                     'flex',
                                                     msg.role === 'user' ? 'justify-end' : 'justify-start',
                                                   )}>
                                        {msg.role === 'user' ? (
                                            <div className="max-w-[80%] rounded-card px-4 py-2 text-on-accent" style={{ background: 'var(--sl-purple)' }}>
                                                <div className="whitespace-pre-wrap text-body-sm">{msg.content}</div>
                                                <div className="mt-1 text-caption text-on-accent/70">
                                                    {msg.timestamp.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                                                </div>
                                            </div>
                                        ) : (
                                            <div
                                                className="max-w-[80%] rounded-card px-4 py-2"
                                                style={{ background: 'var(--surface-raised)' }}
                                            >
                                                {/* Pendant le flux : l'étape de l'agent, au-dessus du texte qui arrive,
                                                    et de quoi l'arrêter (hors de la zone annoncée). */}
                                                {msg.streaming && (
                                                    <div className={cn('flex items-start gap-2', msg.content && 'mb-1')}>
                                                        <div
                                                            role="status"
                                                            className="flex min-w-0 flex-1 items-center gap-2 text-body-sm"
                                                            style={{ color: 'var(--text-muted)' }}
                                                        >
                                                            <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin" aria-hidden />
                                                            <span>{msg.step ?? THINKING_STEP}</span>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={stopAnswer}
                                                            className="-mr-2 flex-shrink-0 rounded-control px-2 py-0.5 text-caption font-medium text-ai hover:bg-hover"
                                                        >
                                                            Stop
                                                        </button>
                                                    </div>
                                                )}
                                                {msg.content && <AIMarkdown text={msg.content} />}
                                                {!msg.streaming && msg.sources && msg.sources.length > 0 && (
                                                    <AnswerSources sources={msg.sources} />
                                                )}
                                                {msg.incomplete && (
                                                    <p
                                                        className="mt-1 text-caption"
                                                        style={{ color: 'var(--text-muted)' }}
                                                        title="The answer was cut off before it was finished."
                                                    >
                                                        (incomplete)
                                                    </p>
                                                )}
                                                {msg.basic && (
                                                    <p className="mt-1 text-caption" style={{ color: 'var(--text-muted)' }}>
                                                        No sources
                                                    </p>
                                                )}
                                                <div className="mt-1 text-caption" style={{ color: 'var(--text-muted)' }}>
                                                    {msg.timestamp.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>

                            {/* Input */}
                            <div className="border-t p-3" style={{ borderColor: 'var(--border)' }}>
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        value={userQuestion}
                                        onChange={(e) => setUserQuestion(e.target.value)}
                                        onKeyPress={(e) => e.key === 'Enter' && !chatLoading && askQuestion()}
                                        maxLength={QUESTION_MAX_LENGTH}
                                        placeholder="Ask your question (e.g., What are the most important genes?)"
                                        disabled={chatLoading}
                                        className="flex-1 rounded-card border px-3 py-2 text-body-sm focus:outline-none focus:ring-1 focus:ring-[var(--sl-purple)] disabled:opacity-50"
                                        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                                    />
                                    <button
                                        onClick={askQuestion}
                                        aria-label="Send question"
                                        disabled={!userQuestion.trim() || chatLoading}
                                        className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-card text-on-accent disabled:opacity-40 disabled:cursor-not-allowed"
                                        style={{ background: 'var(--sl-purple)' }}
                                    >
                                        <Send className="h-4 w-4" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Footer */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
                        <div className="flex flex-wrap items-center gap-2 text-caption" style={{ color: 'var(--text-muted)' }}>
                            {data.cached && (
                                <span
                                    className="inline-flex items-center gap-1 rounded-sm px-2 py-1"
                                    style={{ background: 'var(--surface-raised)', color: 'var(--text-secondary)' }}
                                >
                                    <Database className="h-3 w-3" />
                                    From cache
                                </span>
                            )}
                            <span>Model: {data.model}</span>
                            <span>•</span>
                            <span>Generated: {new Date(data.generated_at).toLocaleString('en-US')}</span>
                        </div>

                        <div className="flex items-center gap-1 text-caption" style={{ color: 'var(--sl-purple)' }}>
                            <Sparkles className="h-3 w-3" />
                            Powered by Gemma 4
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
