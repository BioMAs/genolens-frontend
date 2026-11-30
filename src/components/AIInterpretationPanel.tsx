import React, { useState, useEffect, useId, useLayoutEffect, useRef } from 'react';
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
import { cn } from '@/lib/cn';
import { SUPPORT_EMAIL } from '@/lib/contact';

interface AIInterpretationPanelProps {
    datasetId: string;
    comparisonName: string;
}

interface ChatMessage {
    role: 'user' | 'assistant';
    content: string;
    timestamp: Date;
}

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
        const loadHistory = async () => {
            try {
                const response = await api.get(
                    `/datasets/${datasetId}/comparisons/${encodeURIComponent(comparisonName)}/conversations`
                );

                if (response.data.conversations && response.data.conversations.length > 0) {
                    const conversations = response.data.conversations as ConversationItem[];
                    const loadedMessages: ChatMessage[] = conversations.map((conv) => [
                        {
                            role: 'user' as const,
                            content: conv.question,
                            timestamp: new Date(conv.created_at)
                        },
                        {
                            role: 'assistant' as const,
                            content: conv.answer,
                            timestamp: new Date(conv.created_at)
                        }
                    ]).flat();

                    setChatMessages(loadedMessages);
                }
            } catch (err) {
                console.error('Failed to load conversation history:', err);
            }
        };

        if (datasetId && comparisonName) {
            loadHistory();
        }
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

    const askQuestion = async () => {
        if (!userQuestion.trim()) return;

        const newUserMessage: ChatMessage = {
            role: 'user',
            content: userQuestion,
            timestamp: new Date()
        };

        setChatMessages(prev => [...prev, newUserMessage]);
        setUserQuestion('');
        setChatLoading(true);

        try {
            const response = await api.post(
                `/datasets/${datasetId}/comparisons/${encodeURIComponent(comparisonName)}/ask`,
                {
                    question: newUserMessage.content,
                    context: data?.interpretation || ''
                }
            );

            const assistantMessage: ChatMessage = {
                role: 'assistant',
                content: response.data.answer,
                timestamp: new Date()
            };

            setChatMessages(prev => [...prev, assistantMessage]);
            invalidateUserProfile(queryClient);
        } catch (err: unknown) {
            console.error('AI chat error:', err);
            const status = (err as ApiError).response?.status;

            let errorMsg = "Sorry, I couldn't answer your question. The AI service may be starting up — please try again.";

            if (isAiQuotaExhausted(err)) {
                errorMsg = `**${AI_QUOTA_COPY.title}.** ${aiQuotaMessage(err)}`;
            } else if (status === 403) {
                errorMsg = `${PLAN_GATE_COPY.ai} Visit ${UPGRADE_HREF} to upgrade.`;
            } else if (apiErrorMessage(err)) {
                errorMsg = apiErrorMessage(err) as string;
            }

            const errorMessage: ChatMessage = {
                role: 'assistant',
                content: errorMsg,
                timestamp: new Date()
            };
            setChatMessages(prev => [...prev, errorMessage]);
        } finally {
            setChatLoading(false);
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
                        onClick={() => setShowChat(!showChat)}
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
                            <div className="max-h-96 space-y-3 overflow-y-auto p-4">
                                {chatMessages.length === 0 && (
                                    <div className="py-8 text-center text-body-sm" style={{ color: 'var(--text-muted)' }}>
                                        <MessageCircle className="mx-auto mb-2 h-12 w-12" style={{ color: 'var(--border-strong)' }} />
                                        Ask your first question below
                                    </div>
                                )}
                                {chatMessages.map((msg, idx) => (
                                    <div key={idx} className={cn(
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
                                                <AIMarkdown text={msg.content} />
                                                <div className="mt-1 text-caption" style={{ color: 'var(--text-muted)' }}>
                                                    {msg.timestamp.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ))}
                                {chatLoading && (
                                    <div className="flex justify-start">
                                        <div className="rounded-card px-4 py-2" style={{ background: 'var(--surface-raised)' }}>
                                            <div className="flex items-center gap-2 text-body-sm" style={{ color: 'var(--text-muted)' }}>
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                                <span className="animate-pulse">AI is thinking…</span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Input */}
                            <div className="border-t p-3" style={{ borderColor: 'var(--border)' }}>
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        value={userQuestion}
                                        onChange={(e) => setUserQuestion(e.target.value)}
                                        onKeyPress={(e) => e.key === 'Enter' && !chatLoading && askQuestion()}
                                        placeholder="Ask your question (e.g., What are the most important genes?)"
                                        disabled={chatLoading}
                                        className="flex-1 rounded-card border px-3 py-2 text-body-sm focus:outline-none focus:ring-1 focus:ring-[var(--sl-purple)] disabled:opacity-50"
                                        style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                                    />
                                    <button
                                        onClick={askQuestion}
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
