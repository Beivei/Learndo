import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import type { DocumentPickerAsset } from 'expo-document-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Copy, Feedback, Field, Input, useUiColors } from '../../components/ui';
import { GroupAction, GroupActionRow, GroupSheet } from './group-ui';
import { attachmentBytes, groupBatchLimit, groupFileLimit, groupMimeTypes, maxGroupSelection, safeAttachmentLink } from './attachment-model';
import type { AttachmentKind, AttachmentUpload, GroupAttachment } from './attachment-model';

const sections = [
  { kind: 'link', label: 'Links', icon: 'link-outline' },
  { kind: 'media', label: 'Media', icon: 'image-outline' },
  { kind: 'file', label: 'Files', icon: 'document-outline' },
] as const;
type Download = { attachment: GroupAttachment; content: string | null };
type Panel = 'choose' | AttachmentKind | 'preview' | null;
type AttachmentNative = {
  readPickedFile(uri: string): Promise<string>;
  openDownloadedFile(content: string, mimeType: string): Promise<void>;
};
function nativeAttachments() {
  const { requireNativeModule } = require('expo') as typeof import('expo');
  return requireNativeModule<AttachmentNative>('LearnDOGroupAttachments');
}
const formattedSize = (bytes: number) => bytes >= 1024 * 1024
  ? (bytes / (1024 * 1024)).toFixed(1) + ' MiB'
  : Math.ceil(bytes / 1024) + ' KiB';

export function TaskAttachments({ taskName, items, enabled, blocked, busy, reduced, add, fetchAttachment, statusNotice }: {
  taskName: string; items: GroupAttachment[]; enabled: boolean; blocked: boolean; busy: boolean; reduced: boolean;
  add(items: AttachmentUpload[]): Promise<boolean>;
  fetchAttachment(id: number): Promise<Download>;
  statusNotice?: React.ReactNode;
}) {
  const colors = useUiColors();
  const [expanded, setExpanded] = useState<AttachmentKind[]>([]);
  const [panel, setPanel] = useState<Panel>(null), [preview, setPreview] = useState<Download | null>(null);
  const [chosen, setChosen] = useState<DocumentPickerAsset[]>([]);
  const [url, setUrl] = useState(''), [title, setTitle] = useState('');
  const [error, setError] = useState(''), [working, setWorking] = useState(false);
  const alive = useRef(true), gate = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function run(action: () => Promise<void>, message: string) {
    if (gate.current) return;
    setError(''); gate.current = true; setWorking(true);
    try { await action(); }
    catch { if (alive.current) setError(message); }
    finally { gate.current = false; if (alive.current) setWorking(false); }
  }
  function show(next: Panel) {
    setError(''); setPanel(next); setPreview(null);
  }
  function close() {
    if (!working && !busy) show(null);
  }
  async function pick(kind: 'media' | 'file') {
    const picker = require('expo-document-picker') as typeof import('expo-document-picker');
    const result = await picker.getDocumentAsync({ type: [...groupMimeTypes[kind]], copyToCacheDirectory: false, multiple: true });
    if (!alive.current || result.canceled) return;
    if (result.assets.length > maxGroupSelection || result.assets.some(asset => (asset.size ?? 0) > groupFileLimit)
        || result.assets.reduce((sum, asset) => sum + (asset.size ?? 0), 0) > groupBatchLimit)
      throw Error('Selection exceeds the upload limit.');
    setChosen(result.assets);
  }
  async function submit(kind: AttachmentKind) {
    const items: AttachmentUpload[] = [];
    if (kind === 'link') {
      const link = safeAttachmentLink(url);
      if (!link) throw Error('Invalid link');
      items.push({ kind, title: title.trim() || undefined, url: link });
    } else {
      let total = 0;
      const native = nativeAttachments();
      for (const file of chosen) {
        const content = await native.readPickedFile(file.uri);
        const bytes = attachmentBytes(content);
        if (bytes < 1 || bytes > groupFileLimit || (total += bytes) > groupBatchLimit) throw Error('Invalid file size.');
        items.push({ kind, fileName: file.name, content });
      }
    }
    if (!alive.current || items.length === 0) return;
    if (await add(items) && alive.current) {
      setExpanded(current => current.includes(kind) ? current : [...current, kind]);
      setChosen([]); setUrl(''); setTitle(''); show(null);
    }
  }
  async function inspect(row: GroupAttachment) {
    const data = await fetchAttachment(row.id);
    if (alive.current) { setPreview(data); setPanel('preview'); }
  }
  async function openDownloaded() {
    if (!preview) return;
    // Recheck access just before handing the attachment to the browser or Android viewer.
    const fresh = await fetchAttachment(preview.attachment.id);
    if (!alive.current) return;
    if (fresh.attachment.kind === 'link') {
      const link = fresh.attachment.url && safeAttachmentLink(fresh.attachment.url);
      if (!link) throw Error('Invalid link');
      await Linking.openURL(link);
    } else {
      if (!fresh.content || !fresh.attachment.mimeType) throw Error('Invalid attachment');
      await nativeAttachments().openDownloadedFile(fresh.content, fresh.attachment.mimeType);
    }
  }
  const frozen = blocked || busy || working;
  return <View style={styles.section}>
    <View style={[styles.heading, { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border }]}>
      <Copy variant="label" style={styles.grow} accessibilityRole="header">Attachments · {items.length}</Copy>
      {enabled && <GroupAction label="Add" accessibilityLabel="Add attachment" icon="add-outline" disabled={frozen} onPress={() => show('choose')} />}
    </View>
    {!enabled && <Copy tone="muted">Attachments are unavailable on this backend.</Copy>}
    {error && panel === null ? <Feedback error message={error} /> : null}
    {sections.map(({ kind, label, icon }) => {
      const rows = items.filter(item => item.kind === kind), open = expanded.includes(kind);
      return <View key={kind} style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}>
        <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + rows.length} accessibilityState={{ expanded: open }}
          style={styles.heading} onPress={() => setExpanded(current => open ? current.filter(x => x !== kind) : [...current, kind])}>
          <Ionicons name={icon} size={21} color={colors.action} /><Copy variant="label" style={styles.grow}>{label}</Copy>
          <Copy tone="muted">{rows.length}</Copy><Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
        </Pressable>
        {open && (rows.length ? rows.map(row => <Pressable key={row.id} accessibilityRole="button" disabled={working} style={[styles.heading, styles.child]}
          accessibilityLabel={(kind === 'media' ? 'Preview ' : 'Open ') + row.title}
          onPress={() => void run(() => inspect(row), 'This attachment could not be opened. Check your connection or access.')}>
          <View style={styles.grow}><Copy variant="label">{row.title}</Copy>
            <Copy tone="muted" variant="caption">{row.url ?? formattedSize(row.byteCount)}</Copy></View>
          <Copy variant="caption" tone="action">{kind === 'media' ? 'Preview' : 'Open'}</Copy>
        </Pressable>) : <Copy style={styles.child} tone="muted">Nothing here yet</Copy>)}
      </View>;
    })}
    {panel === 'choose' && <GroupSheet title="Add attachment" reduced={reduced} onClose={close}>
      <Copy tone="muted">Adding to “{taskName}”.</Copy>
      <GroupActionRow label="Add link" detail="Paste a web address." icon="link-outline" disabled={frozen} onPress={() => show('link')} />
      <GroupActionRow label="Add media" detail="Choose photos or videos." icon="image-outline" disabled={frozen} onPress={() => { setChosen([]); show('media'); }} />
      <GroupActionRow label="Add file" detail="Choose documents." icon="document-outline" disabled={frozen} onPress={() => { setChosen([]); show('file'); }} />
    </GroupSheet>}
    {(panel === 'link' || panel === 'media' || panel === 'file') && <GroupSheet
      title={panel === 'link' ? 'Add link' : panel === 'media' ? 'Choose media' : 'Choose files'} reduced={reduced} onClose={close}>
      <Copy tone="muted">Adding to “{taskName}”.</Copy>
      {error ? <Feedback error message={error} /> : null}
      {statusNotice}
      {panel === 'link' ? <>
        <Field label="Web address" hint="HTTPS links only" error={url && !safeAttachmentLink(url) ? 'Enter a valid HTTPS address.' : undefined}>
          <Input accessibilityLabel="Web address" autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!frozen}
            value={url} maxLength={2048} onChangeText={setUrl} />
        </Field>
        <Field label="Title (optional)"><Input accessibilityLabel="Link title" editable={!frozen} value={title} maxLength={150} onChangeText={setTitle} /></Field>
        <Button label="Add link" busy={working || busy} disabled={frozen || !safeAttachmentLink(url)}
          onPress={() => void run(() => submit('link'), 'Check the link and try again.')} />
      </> : <>
        <Copy tone="muted">{panel === 'media' ? 'JPEG, PNG or MP4.' : 'PDF, DOCX or XLSX.'} Up to 4 items, 5 MiB per item and 8 MiB total.</Copy>
        <Button label={panel === 'media' ? 'Choose photos or videos' : 'Choose documents'} variant="secondary" disabled={frozen}
          onPress={() => void run(() => pick(panel), 'Select up to 4 supported files, each no larger than 5 MiB and up to 8 MiB total.')} />
        {chosen.map((file, index) => <View key={file.uri + ':' + index} style={styles.heading}>
          <View style={styles.grow}><Copy variant="label">{file.name}</Copy>
            {file.size ? <Copy variant="caption" tone="muted">{formattedSize(file.size)}</Copy> : null}</View>
          <GroupAction label="Deselect" accessibilityLabel={'Deselect ' + file.name} disabled={frozen}
            onPress={() => setChosen(list => list.filter((_, i) => i !== index))} />
        </View>)}
        <Button label={chosen.length ? 'Add ' + chosen.length + ' selected' : 'Select items to add'} busy={working || busy} disabled={frozen || !chosen.length}
          onPress={() => void run(() => submit(panel), 'The selected file could not be read. Check its format and size.')} />
      </>}
    </GroupSheet>}
    {panel === 'preview' && preview && <GroupSheet title={preview.attachment.kind === 'media' ? 'Preview media' : 'Open attachment'} reduced={reduced} onClose={close}>
      <Copy variant="heading">{preview.attachment.title}</Copy>
      {preview.attachment.url ? <Copy tone="muted" selectable>{preview.attachment.url}</Copy> :
        <Copy tone="muted">{preview.attachment.fileName} · {formattedSize(preview.attachment.byteCount)}</Copy>}
      {preview.attachment.kind === 'media' && preview.attachment.mimeType?.startsWith('image/') && preview.content ?
        <Image accessible accessibilityLabel={preview.attachment.title}
          source={{ uri: 'data:' + preview.attachment.mimeType + ';base64,' + preview.content }} resizeMode="contain" style={styles.preview} /> : null}
      {error ? <Feedback error message={error} /> : null}
      <Button label={preview.attachment.kind === 'link' ? 'Open in browser' : preview.attachment.mimeType === 'video/mp4' ? 'Play video' : 'Open with an app'} busy={working}
        onPress={() => void run(openDownloaded, 'This attachment could not be opened. Check your access or choose a compatible app.')} />
    </GroupSheet>}
  </View>;
}

const styles = StyleSheet.create({
  section: { marginTop: 22 }, grow: { flex: 1, minWidth: 0 },
  heading: { minHeight: 48, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'space-between' },
  child: { paddingStart: 26, paddingVertical: 6 }, preview: { width: '100%', height: 280 },
});
