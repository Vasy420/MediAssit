import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api } from '../api/client';
import { useSettings } from '../contexts/SettingsContext';
import { spacing, typography } from './theme';

type Status = 'checking' | 'online' | 'offline' | 'waking';

const WAKE_WINDOW_MS = 90000;
const POLL_MS = 3000;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function ServerStatus() {
  const { theme } = useSettings();
  const [status, setStatus] = useState<Status>('checking');
  const requestId = useRef(0);
  const waking = useRef(false);

  const ask = useCallback(async (wake: boolean): Promise<string | undefined> => {
    const res = wake
      ? await api.post<{ ai_service?: string }>('/api/ai/wake', {})
      : await api.get<{ ai_service?: string }>('/api/ai/health');
    return res.data?.ai_service;
  }, []);

  const read = useCallback(async (wake: boolean) => {
    // A health check that started before the click must not paint Offline
    // over a wake that is still in progress.
    if (!wake && waking.current) return;
    const mine = ++requestId.current;
    if (wake) waking.current = true;
    setStatus(wake ? 'waking' : 'checking');
    const deadline = Date.now() + (wake ? WAKE_WINDOW_MS : 0);
    let first = true;
    try {
      while (mine === requestId.current) {
        let service: string | undefined;
        try {
          service = await ask(wake && first);
        } catch {
          service = undefined;
        }
        first = false;
        if (mine !== requestId.current) return;
        if (service === 'online') {
          setStatus('online');
          return;
        }
        if (!wake || Date.now() >= deadline) {
          setStatus('offline');
          return;
        }
        setStatus('waking');
        const pause = Math.min(POLL_MS, deadline - Date.now());
        if (pause <= 0) {
          setStatus('offline');
          return;
        }
        await wait(pause);
      }
    } finally {
      if (wake && mine === requestId.current) waking.current = false;
    }
  }, [ask]);

  useFocusEffect(useCallback(() => {
    void read(false);
    return () => {
      if (waking.current) return;
      requestId.current += 1;
    };
  }, [read]));

  useEffect(() => () => {
    requestId.current += 1;
    waking.current = false;
  }, []);

  const color = status === 'online' ? theme.success : status === 'offline' ? theme.danger : theme.inkSubtle;
  const label = status === 'online' ? 'Online' : status === 'offline' ? 'Offline' : status === 'waking' ? 'Waking' : 'Checking';

  return (
    <View style={styles.row}>
      {status === 'checking' || status === 'waking' ? (
        <ActivityIndicator size="small" color={color} style={styles.spinner} />
      ) : (
        <View style={[styles.dot, { backgroundColor: color }]} />
      )}
      <Text style={[styles.label, { color: theme.inkMuted }]}>{label}</Text>
      {status === 'offline' ? (
        <Pressable onPress={() => void read(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Wake server">
          <Text style={[styles.wake, { color: theme.primary }]}>Wake</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.sm, minHeight: 22, marginBottom: spacing.sm },
  dot: { width: 7, height: 7, borderRadius: 4 },
  spinner: { transform: [{ scale: 0.7 }] },
  label: { ...typography.caption },
  wake: { ...typography.caption, fontWeight: '700' },
});
