import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api/client';
import type { ScannedReport } from '../../../src/types';
import { Card } from '../../../src/ui/Card';
import { Screen } from '../../../src/ui/Screen';
import { useSettings } from '../../../src/contexts/SettingsContext';
import { layout, spacing, typography, type ThemeColors } from '../../../src/ui/theme';

export default function ScanDetailScreen() {
  const { theme } = useSettings();
  const styles = makeStyles(theme);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [scan, setScan] = useState<ScannedReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<ScannedReport>(`/api/scan/${id}`)
      .then((res) => setScan((res.data as unknown as ScannedReport) ?? null))
      .catch(() => setScan(null))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />;
  if (!scan) return <Screen><Text style={styles.error}>Scan not found.</Text></Screen>;

  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Scan {scan.scan_id}</Text>
        <Text style={styles.meta}>{new Date(scan.created_at).toLocaleString()}</Text>

        {!!scan.ai_summary && (
          <Card style={styles.card}>
            <Text style={styles.sectionTitle}>AI Summary</Text>
            <Text style={styles.summary}>{scan.ai_summary}</Text>
          </Card>
        )}

        <Card style={styles.card}>
          <Text style={styles.sectionTitle}>Extracted Text</Text>
          <Text style={styles.raw}>{scan.raw_text}</Text>
        </Card>
      </ScrollView>
    </Screen>
  );
}

function makeStyles(theme: ThemeColors) {
  return StyleSheet.create({
  content: { padding: layout.horizontalPadding, paddingBottom: 40 },
  title: { ...typography.title, color: theme.ink },
  meta: { ...typography.caption, color: theme.inkSubtle, marginTop: spacing.xs, marginBottom: spacing.lg },
  card: { marginBottom: spacing.md },
  sectionTitle: { ...typography.heading, color: theme.ink, marginBottom: spacing.sm },
  summary: { ...typography.body, color: theme.ink, lineHeight: 22 },
  raw: { ...typography.caption, color: theme.inkMuted, lineHeight: 18 },
  error: { textAlign: 'center', color: theme.inkSubtle, marginTop: 60, fontSize: 16 },
});
}
