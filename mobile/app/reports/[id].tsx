import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../src/api/client';
import type { MedicalReport } from '../../src/types';
import { Card } from '../../src/ui/Card';
import { Screen } from '../../src/ui/Screen';
import { useSettings } from '../../src/contexts/SettingsContext';
import { speak } from '../../src/services/voice';
import { layout, spacing, typography, type ThemeColors } from '../../src/ui/theme';

export default function ReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [report, setReport] = useState<MedicalReport | null>(null);
  const { theme, readAloud } = useSettings();
  const styles = makeStyles(theme);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadReport() {
      try {
        const res = await api.get<MedicalReport>(`/api/reports/${id}`);
        setReport((res.data as unknown as MedicalReport) ?? null);
      } catch {
        setReport(null);
      } finally {
        setLoading(false);
      }
    }
    if (id) loadReport();
  }, [id]);

  useEffect(() => {
    if (report && readAloud) {
      const fields = [
        report.symptoms ? 'Symptoms: ' + (Array.isArray(report.symptoms) ? report.symptoms.join(', ') : report.symptoms) : '',
        report.clinical_observations ? 'Observations: ' + report.clinical_observations : '',
        report.doctor_diagnosis ? 'Diagnosis: ' + report.doctor_diagnosis : '',
        report.treatment ? 'Treatment: ' + report.treatment : '',
        report.prescription ? 'Prescription: ' + report.prescription : '',
        report.follow_up ? 'Follow-up: ' + report.follow_up : '',
      ].filter(Boolean).join('. ');
      if (fields) speak('Medical report. ' + fields);
    }
  }, [report, readAloud]);

  if (loading) return <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />;
  if (!report) return <Screen><Text style={styles.error}>Report not found.</Text></Screen>;

  return (
    <Screen padded={false}>
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Medical Report</Text>
      <Text style={styles.date}>{new Date(report.created_at ?? report.date ?? new Date().toISOString()).toLocaleDateString('en-US', { dateStyle: 'long' })}</Text>

      <Field label="Symptoms" value={Array.isArray(report.symptoms) ? report.symptoms.join(', ') : report.symptoms} />
      <Field label="Clinical Observations" value={report.clinical_observations} />
      <Field label="Diagnosis" value={report.doctor_diagnosis} />
      <Field label="Treatment" value={report.treatment} />
      <Field label="Prescription" value={report.prescription} />
      <Field label="Follow-up" value={report.follow_up} />
    </ScrollView>
    </Screen>
  );
}

function Field({ label, value }: { label: string; value?: string }) {
  const { theme } = useSettings();
  const styles = makeStyles(theme);
  if (!value) return null;
  return (
    <Card style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value}</Text>
    </Card>
  );
}

function makeStyles(theme: ThemeColors) {
  return StyleSheet.create({
  container: { padding: layout.horizontalPadding, paddingBottom: 40 },
  title: { ...typography.title, color: theme.ink, marginBottom: spacing.xs },
  date: { ...typography.caption, color: theme.inkMuted, marginBottom: spacing.xl },
  error: { textAlign: 'center', color: theme.inkSubtle, marginTop: 60, fontSize: 16 },
  field: { marginBottom: spacing.md },
  fieldLabel: { ...typography.caption, color: theme.inkMuted, marginBottom: spacing.xs, textTransform: 'uppercase' },
  fieldValue: { ...typography.body, color: theme.ink },
});
}
