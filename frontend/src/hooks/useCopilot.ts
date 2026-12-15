import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { fetchCopilotSuggestions, sendCopilotMessage } from '../services/api';
import type { CopilotEvidenceItem, CopilotSuggestionsResponse } from '../types/api';

import { alertQuestions, type Insight } from '../modules/intelligence/links';
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  evidence?: CopilotEvidenceItem[];
  suggestions?: string[];
  model?: string;
}

export const MAX_MESSAGE_LENGTH = 2000;

export function useCopilot(enabled = true, canSend = true) {
  const [meta, setMeta] = useState<CopilotSuggestionsResponse | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const [linked, setLinked] = useState<Insight | null>(null);
  const request = useRef<AbortController | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const loadSuggestions = useCallback(async (signal?: AbortSignal) => {
    setMeta(null);
    setMetaLoading(true);
    setMetaError(null);
    try {
      const response = await fetchCopilotSuggestions(signal);
      if (!signal?.aborted) {
        setMeta(response);
      }
    } catch (err) {
      if (signal?.aborted) return;
      const msg = err instanceof Error ? err.message : 'Unable to load AI Business Copilot status.';
      setMetaError(msg);
    } finally {
      if (!signal?.aborted) {
        setMetaLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void loadSuggestions(controller.signal);
    return () => controller.abort();
  }, [loadSuggestions, enabled]);

  const ready =
    enabled &&
    canSend &&
    !!meta?.ai_configured &&
    !!meta.database_configured &&
    !metaLoading &&
    !metaError;
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    []
  );
  function stop() {
    if (!request.current) return;
    request.current.abort();
    request.current = null;
    setSending(false);
    setCancelled(true);
    textareaRef.current?.focus();
  }
  function attachInsight(next: Insight | null) {
    setInputValue((old) =>
      !old || (linked && alertQuestions(linked.alert).includes(old))
        ? next
          ? alertQuestions(next.alert)[0]
          : ''
        : old
    );
    setLinked(next);
    setValidationError(null);
  }

  const submitPrompt = useCallback(
    async (rawText: string, options?: { isRetry?: boolean }) => {
      if (request.current || !ready) return;

      const trimmed = rawText.trim();
      if (!trimmed) {
        setValidationError('Enter a question first.');
        return;
      }
      if (trimmed.length > MAX_MESSAGE_LENGTH) {
        setValidationError(`Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
        return;
      }

      setValidationError(null);
      setSendError(null);
      setLastFailedPrompt(null);
      setCancelled(false);
      const controller = new AbortController();
      request.current = controller;

      if (!options?.isRetry) {
        const userMessage: ChatMessage = {
          id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: 'user',
          content: trimmed,
          timestamp: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, userMessage]);
        setInputValue('');
      }

      setSending(true);
      try {
        const result = await sendCopilotMessage(
          {
            message: trimmed,
            conversation_id: conversationId,
          },
          controller.signal
        );
        if (controller.signal.aborted) return;
        if (!result || typeof result.answer !== 'string' || !result.answer.trim()) {
          throw new Error('Copilot returned an empty response. Please try again.');
        }

        setConversationId(result.conversation_id);
        const assistantMessage: ChatMessage = {
          id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: 'assistant',
          content: result.answer,
          timestamp: result.generated_at || new Date().toISOString(),
          evidence: result.evidence,
          suggestions: result.suggestions,
          model: result.model,
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : 'AI Business Copilot could not generate a response right now.';
        setSendError(message);
        setLastFailedPrompt(trimmed);
      } finally {
        if (request.current === controller) {
          request.current = null;
          setSending(false);
        }
      }
    },
    [conversationId, ready]
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitPrompt(inputValue);
    }
  };

  const handleClearConversation = () => {
    if (sending || !enabled) return;
    setCancelled(false);
    setLinked(null);
    setInputValue('');
    setMessages([]);
    setConversationId(null);
    setSendError(null);
    setLastFailedPrompt(null);
    setValidationError(null);
    textareaRef.current?.focus();
  };

  const suggestedQuestions = meta?.suggestions ?? [];
  const latestFollowUps =
    [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && m.suggestions && m.suggestions.length > 0)
      ?.suggestions ?? [];

  return {
    ready,
    canSend,
    linked,
    attachInsight,
    stop,
    cancelled,
    meta,
    metaLoading,
    metaError,
    loadSuggestions,
    messages,
    textareaRef,
    inputValue,
    setInputValue,
    sending,
    sendError,
    lastFailedPrompt,
    submitPrompt,
    handleKeyDown,
    handleClearConversation,
    validationError,
    setValidationError,
    suggestedQuestions,
    latestFollowUps,
  };
}
