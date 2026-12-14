import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, Alert,
} from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AI } from '../src/api/api';
import { Colors, Fonts } from '../src/theme';
import ActionCard from '../src/components/ai/ActionCard';
import PaywallBanner from '../src/components/ai/PaywallBanner';
import { TripResultCard, BuddyResultCard } from '../src/components/ai/ResultCards';
import type { ActionCard as ActionCardType, Paywall, ToolResult } from '../src/components/ai/types';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actionCards?: ActionCardType[];
  results?: ToolResult[];
  paywall?: Paywall | null;
  suggestions?: string[];
  // Set on a failed turn: tapping "Try again" resends this text.
  retryText?: string;
}

const FALLBACK_OPENER: Message = {
  id: 'opener',
  role: 'assistant',
  content: "Hi! I'm your TripMatch curator. Tell me where you'd love to go — I'll find real trips and travel buddies, and set things up so you just tap to confirm.",
  suggestions: ['Find me a trip', 'Match me with travel buddies', 'Plan a new trip'],
};

let seq = 0;
const nextId = () => `m_${Date.now()}_${seq++}`;

const errorMessage = (e: unknown) => {
  const err = e as { response?: { data?: { message?: string } }; code?: string };
  if (err.response?.data?.message) return err.response.data.message;
  if (err.code === 'ECONNABORTED') return 'That took too long. Please try again.';
  return "I'm having trouble connecting right now. Please try again in a moment.";
};

export default function AIPlannerScreen() {
  const [messages, setMessages] = useState<Message[]>([FALLBACK_OPENER]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [conversationId, setConversationId] = useState<string>();
  const listRef = useRef<FlatList<Message>>(null);

  // Personalised greeting (no LLM call, instant). Falls back silently.
  const loadOpener = useCallback(async () => {
    try {
      const o = await AI.getOpener();
      if (o?.greeting) {
        setMessages([{ id: 'opener', role: 'assistant', content: o.greeting, suggestions: o.suggestions }]);
      }
    } catch {
      /* keep the fallback opener */
    }
  }, []);

  useEffect(() => { loadOpener(); }, [loadOpener]);

  useEffect(() => {
    const t = setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [messages, sending]);

  const send = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text || sending) return;

    // Drop any previous failed-turn bubble when the user tries again.
    setMessages((prev) => [...prev.filter((m) => !m.retryText), { id: nextId(), role: 'user', content: text }]);
    setInput('');
    setSending(true);

    try {
      const res = await AI.chat(text, conversationId);
      if (res.conversationId) setConversationId(res.conversationId);
      setMessages((prev) => [...prev, {
        id: nextId(),
        role: 'assistant',
        content: res.reply || "I couldn't come up with a reply. Could you rephrase that?",
        actionCards: res.actionCards,
        results: res.results,
        paywall: res.paywall,
        suggestions: res.suggestions,
      }]);
    } catch (e) {
      setMessages((prev) => [...prev, { id: nextId(), role: 'assistant', content: errorMessage(e), retryText: text }]);
    } finally {
      setSending(false);
    }
  }, [conversationId, sending]);

  const startOver = () => {
    Alert.alert('Start a new conversation?', 'Your current chat will be cleared from this screen.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'New chat',
        style: 'destructive',
        onPress: () => {
          setConversationId(undefined);
          setInput('');
          setMessages([FALLBACK_OPENER]);
          loadOpener();
        },
      },
    ]);
  };

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  const renderMessage = ({ item }: { item: Message }) => {
    const isUser = item.role === 'user';
    const trips = item.results?.flatMap((r) => r.trips ?? []) ?? [];
    const buddies = item.results?.flatMap((r) => r.buddies ?? []) ?? [];
    const suggestions = !sending && item.id === lastAssistantId ? item.suggestions ?? [] : [];
    const retryText = item.retryText;

    return (
      <View style={[styles.turn, isUser && styles.turnUser]}>
        <View style={[styles.bubble, isUser ? styles.userBubble : styles.assistantBubble, !!retryText && styles.errorBubble]}>
          <Text style={[styles.messageText, isUser && styles.userText]}>{item.content}</Text>
        </View>

        {trips.length > 0 && (
          <View style={styles.stack}>
            {trips.map((t) => <TripResultCard key={t.id} trip={t} />)}
          </View>
        )}
        {buddies.length > 0 && (
          <View style={styles.stack}>
            {buddies.map((b) => <BuddyResultCard key={b.id} buddy={b} />)}
          </View>
        )}
        {!!item.actionCards?.length && (
          <View style={styles.stack}>
            {item.actionCards.map((c) => <ActionCard key={c.id} card={c} />)}
          </View>
        )}
        {item.paywall && <View style={styles.stack}><PaywallBanner paywall={item.paywall} /></View>}

        {!!retryText && (
          <TouchableOpacity style={styles.chip} onPress={() => send(retryText)} disabled={sending}>
            <Ionicons name="refresh" size={12} color={Colors.forest} />
            <Text style={styles.chipText}>Try again</Text>
          </TouchableOpacity>
        )}

        {suggestions.length > 0 && (
          <View style={styles.chips}>
            {suggestions.map((s) => (
              <TouchableOpacity key={s} style={styles.chip} onPress={() => send(s)}>
                <Text style={styles.chipText}>{s}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Trip Curator',
          headerShown: true,
          headerRight: () => (
            <View style={styles.headerActions}>
              <TouchableOpacity onPress={() => router.push('/alerts')} accessibilityLabel="Trip alerts" style={styles.headerBtn}>
                <Ionicons name="notifications-outline" size={20} color={Colors.primaryDark} />
              </TouchableOpacity>
              <TouchableOpacity onPress={startOver} accessibilityLabel="New conversation" style={styles.headerBtn}>
                <Ionicons name="create-outline" size={20} color={Colors.primaryDark} />
              </TouchableOpacity>
            </View>
          ),
        }}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={renderMessage}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={sending ? (
            <View style={[styles.bubble, styles.assistantBubble, styles.thinking]}>
              <ActivityIndicator size="small" color={Colors.primary} />
              <Text style={styles.thinkingText}>Finding the best options…</Text>
            </View>
          ) : null}
        />

        <View style={styles.inputBar}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Where do you want to go?"
            placeholderTextColor={Colors.textLight}
            multiline
            maxLength={1000}
            editable={!sending}
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!input.trim() || sending) && styles.sendBtnDisabled]}
            onPress={() => send(input)}
            disabled={!input.trim() || sending}
            accessibilityLabel="Send"
          >
            {sending
              ? <ActivityIndicator size="small" color={Colors.white} />
              : <Ionicons name="arrow-up" size={18} color={Colors.white} />}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.mist },
  list: { padding: 16, gap: 14, flexGrow: 1, justifyContent: 'flex-end' },
  turn: { alignItems: 'flex-start', gap: 8 },
  turnUser: { alignItems: 'flex-end' },
  bubble: { maxWidth: '88%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  userBubble: { backgroundColor: Colors.primary, borderBottomRightRadius: 4 },
  assistantBubble: {
    backgroundColor: Colors.bgCard,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  errorBubble: { borderColor: Colors.errorBorder, backgroundColor: Colors.errorBg },
  messageText: { fontSize: 15, fontFamily: Fonts.body, color: Colors.textBody, lineHeight: 21 },
  userText: { color: Colors.white },
  stack: { width: '100%', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: Colors.primaryLight,
  },
  chipText: { fontSize: 12, fontFamily: Fonts.bodySemiBold, color: Colors.forest },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 14 },
  thinkingText: { fontSize: 13, fontFamily: Fonts.body, color: Colors.textMuted },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 8 },
  headerBtn: { padding: 6 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 12,
    backgroundColor: Colors.bgCard,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: Fonts.body,
    color: Colors.textDark,
    backgroundColor: Colors.bgInput,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: { opacity: 0.4 },
});
