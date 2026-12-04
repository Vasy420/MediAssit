import { useCallback, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../src/api/client';
import type { TimelineEntry } from '../src/types';
import { Card } from '../src/ui/Card';
import { Screen } from '../src/ui/Screen';
import { useSettings } from '../src/contexts/SettingsContext';
import { type ThemeColors, layout, radii, spacing, typography } from '../src/ui/theme';

function typeMeta(theme: ThemeColors): Record<TimelineEntry['type'], { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }> {
  return {
    appointment: { icon: 'calendar', color: theme.primary, bg: theme.primarySoft },
    report: { icon: 'document-text', color: theme.accent, bg: theme.accentSoft },
    prescription: { icon: 'medkit', color: theme.success, bg: theme.successSoft },
    preconsult: { icon: 'clipboard', color: theme.warning, bg: theme.warningSoft },
    triage: { icon: 'chatbubbles', color: theme.accent, bg: theme.accentSoft },
  };
}

export default function TimelineScreen() {
  const { theme } = useSettings();
  const styles = makeStyles(theme);
  const router = useRouter();
  const { patientId } = useLocalSearchParams<{ patientId?: string }>();
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const endpoint = patientId ? `/api/timeline/patient/${patientId}` : '/api/timeline/me';
      const res = await api.get<TimelineEntry[]>(endpoint);
      setEntries(Array.isArray(res.data) ? res.data : []);
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (loading) return <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />;

  return (
    <Screen padded={false}>
      <FlatList
        data={entries}
        keyExtractor={(item) => `${item.type}-${item.id}`}
        contentContainerStyle={styles.list}
        ListHeaderComponent={<Text style={styles.title}>{patientId ? 'Health Timeline' : 'My Health Timeline'}</Text>}
        ListEmptyComponent={<Text style={styles.empty}>No health records yet. Book an appointment to get started.</Text>}
        renderItem={({ item }) => {
          const meta = typeMeta(theme)[item.type] ?? typeMeta(theme).triage;
          return (
            <Pressable
              onPress={() => (item.link ? router.push(item.link as never) : undefined)}
              disabled={!item.link}
            >
              <Card style={styles.card}>
                <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
                  <Ionicons name={meta.icon} size={18} color={meta.color} />
                </View>
                <View style={styles.copy}>
                  <Text style={styles.entryTitle}>{item.title}</Text>
                  <Text style={styles.entrySub}>{item.subtitle}</Text>
                  {!!item.doctor_name && <Text style={styles.entryDoctor}>{item.doctor_name}</Text>}
                </View>
                <View style={styles.right}>
                  <Text style={styles.date}>{item.date}</Text>
                  {!!item.status && <Text style={[styles.status, { color: meta.color }]}>{item.status}</Text>}
                </View>
              </Card>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}

function makeStyles(theme: ThemeColors) {
  return StyleSheet.create({
  list: { padding: layout.horizontalPadding, paddingBottom: 40 },
  title: { ...typography.title, color: theme.ink, marginBottom: spacing.lg },
  empty: { ...typography.body, color: theme.inkSubtle, textAlign: 'center', marginTop: 60 },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm },
  iconWrap: { width: 40, height: 40, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1 },
  entryTitle: { ...typography.heading, color: theme.ink },
  entrySub: { ...typography.caption, color: theme.inkMuted, marginTop: 2 },
  entryDoctor: { ...typography.caption, color: theme.primaryDark, marginTop: 1 },
  right: { alignItems: 'flex-end', gap: spacing.xs },
  date: { ...typography.caption, color: theme.inkSubtle },
  status: { ...typography.caption, fontWeight: '700', textTransform: 'capitalize' },
});
}
