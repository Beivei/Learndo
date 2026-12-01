import { ScheduleConfirmation } from '../schedule/confirmation';
import { pendingScheduleOperations } from '../schedule/pending-operations';
import { personalScheduleApi } from '../schedule/use-personal-schedule';
import { scheduleDraftMemory } from '../schedule/draft-memory';
import { newScheduleId } from '../schedule/schedule-id';
import { useAuth } from '../auth/provider';
import type { OperationResult } from '../schedule/personal-api';
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Copy, Feedback, useUiColors } from '../../components/ui';
import { ScheduleAction, ScheduleFooter, ScheduleHeader, scheduleVisual } from '../schedule/visual-ui';
import { useAccessibleMotion } from '../student-profile/motion';
import type { ClassInput } from '../schedule/model';
import { CorConfirmRows, CorDraftRow, CorImportFooter, CorStepIndicator, DraftEditor } from './visual-ui';
import { studentFeaturesApi, useStudentFeatures } from '../student-features/provider';
import { CorReviewChangedError } from './contracts';
import type { CorReview } from './contracts';
import { cancelCor, corAvailable, discardCor, recognizeCor } from './native';
import { parseCorDocument, validDraft } from './parser';
import type { CorDraft } from './parser';

export function StudentCorScreen() {
  const router = useRouter(), { schedule } = useStudentFeatures(), {state:auth}=useAuth();
  const colors = useUiColors(), { reduced } = useAccessibleMotion();
  const owner=String(auth.user?.id??'unavailable');
  const [drafts, setDrafts] = useState<CorDraft[]>(()=>scheduleDraftMemory.readCor(owner)), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [editing, setEditing] = useState<CorDraft | null>(null), [review, setReview] = useState<{ plan: ClassInput[]; details: CorReview } | null>(null);
  const [saved, setSaved] = useState(false), [privacy, setPrivacy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [stage,setStage]=useState<1|2|3>(()=>scheduleDraftMemory.readCor(owner).length?2:1),[touched,setTouched]=useState(false),[duplicatesOpen,setDuplicatesOpen]=useState(false),[result,setResult]=useState<OperationResult|null>(null),[,redraw]=useState(0),[discardAction,setDiscardAction]=useState<null|(()=>void)>(null);
  const mounted=useRef(true);useEffect(()=>{mounted.current=true;const stop=pendingScheduleOperations.subscribe(()=>{if(mounted.current)redraw(n=>n+1);});return()=>{mounted.current=false;stop();};},[]);
  const pending=pendingScheduleOperations.get(owner),unconfirmed=pending?.state==='unconfirmed'&&pending.input.kind==='importCor';
  useEffect(()=>{if(pending?.input.kind==='importCor'&&pending.state==='committed'){setSaved(true);setResult(pending.result);setDrafts([]);setReview(null);}},[pending]);
  useEffect(()=>{scheduleDraftMemory.saveCor(owner,drafts);},[owner,drafts]);

  const generation = useRef(0), inFlight = useRef(false);
  useEffect(() => () => { generation.current++; cancelCor(); }, []);
  const selected = drafts.flatMap(d => d.selected && validDraft(d.input) ? [{ ...d, input: d.input }] : []);
  function changeDrafts(update: (old: CorDraft[]) => CorDraft[]) { setTouched(true); setDrafts(update); setReview(null); setSaved(false); setMessage(''); }
  function cancel() { generation.current++; cancelCor(); inFlight.current = false; setBusy(false); setScanning(false); setReview(null); setMessage('Scan cancelled. Your Schedule is unchanged.'); }
  async function pick() {if(busy||unconfirmed)return;if(drafts.length){setDiscardAction(()=>()=>{setDiscardAction(null);void scan();});}else await scan();}
  function finishResult(){pendingScheduleOperations.acknowledge(owner);router.back();}
  function back(){if(busy||pending?.state==='saving')return;if(saved){finishResult();return;}if(unconfirmed){router.back();return;}if(stage===3){setReview(null);setStage(2);}else if(stage===2){const leave=()=>{setDrafts([]);setTouched(false);setStage(1);setDiscardAction(null);};if(touched)setDiscardAction(()=>leave);else leave();}else router.back();}
  useEffect(()=>{const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{back();return true;});return()=>subscription.remove();});
  async function scan() {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setScanning(true); setMessage(''); setReview(null);
    const epoch = ++generation.current;
    let uri: string | undefined;
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, multiple: false });
      if (!picked.canceled) {
        uri = picked.assets[0]?.uri;
        if ((picked.assets[0]?.size ?? 0) > 20 * 1024 * 1024) throw Error('Choose a PDF/image smaller than 20 MB.');
      }
      if (!uri || generation.current !== epoch) return;
      const result = await recognizeCor(uri);
      if (generation.current !== epoch) return;
      const { drafts: found } = parseCorDocument(result);
      pendingScheduleOperations.acknowledge(owner); setDrafts(found); setStage(found.length?2:1); setTouched(false); setSaved(false);
      if (!found.length) setMessage('Schedule unreadable. Try a clearer image or add meetings manually.');
    } catch (error) {
      if (generation.current === epoch) setMessage(error instanceof Error && error.message==='Choose a PDF/image smaller than 20 MB.' ? 'Choose a PDF/image smaller than 20 MiB.' : 'Could not read this file. Try another PDF or image, or add classes manually.');
    } finally { if (uri) discardCor(uri); if (generation.current === epoch) { inFlight.current = false; setBusy(false); setScanning(false); } }
  }
  async function check() {
    if (inFlight.current || !selected.length) return;
    const plan = selected.map(d => ({ ...d.input })), epoch = ++generation.current;
    inFlight.current = true; setBusy(true); setMessage('');
    try {
      const details = await studentFeaturesApi.schedule.reviewCor(plan);
      if (generation.current === epoch) { setReview({ plan, details }); setDuplicatesOpen(false); setStage(3); }
    } catch { if (generation.current === epoch) setMessage('Could not check your current Schedule. Reconnect and try again. Nothing was imported.'); }
    finally { if (generation.current === epoch) { inFlight.current = false; setBusy(false); } }
  }
  async function save(){
    if(!review||inFlight.current||unconfirmed)return;const epoch=++generation.current;inFlight.current=true;setBusy(true);setMessage('');
    const input={operationId:newScheduleId(),kind:'importCor' as const,subjectId:null,meetingId:null,expectedSubjectVersion:null,expectedMeetingVersion:null,subject:null,meetings:null,reviewToken:review.details.reviewToken,corMeetings:review.plan.map(p=>({...p}))};
    try{const confirmed=await pendingScheduleOperations.submit(owner,input,personalScheduleApi.operate);if(!confirmed||!mounted.current||generation.current!==epoch)return;setResult(confirmed);setSaved(true);setDrafts([]);setReview(null);void schedule.refresh();}
    catch(error){if(!mounted.current||generation.current!==epoch)return;if(error instanceof CorReviewChangedError)setReview(old=>old?{...old,details:error.review}:null);setMessage(error instanceof Error?error.message:'Your import could not be confirmed.');}
    finally{if(mounted.current&&generation.current===epoch){inFlight.current=false;setBusy(false);}}
  }
  async function reconcile(){try{const receipt=await pendingScheduleOperations.reconcile(owner,personalScheduleApi.receipt);if(!mounted.current)return;if(receipt?.state==='committed'){setSaved(true);setResult(receipt.result);setDrafts([]);setReview(null);void schedule.refresh();}else setMessage('This import is still unconfirmed. No automatic retry will occur.');}catch{if(mounted.current)setMessage('Could not confirm the import. Reconnect and check again.');}}
  const allCompleteSelected = selected.length > 0 && selected.length === drafts.filter(d => validDraft(d.input)).length;
  const blocked = busy || unconfirmed || pending?.state === 'saving';
  const returnToReview = () => { setReview(null); setStage(2); };
  return <SafeAreaView style={[scheduleVisual.page, { backgroundColor: colors.background }]}>
    <ScheduleHeader title="Scan COR" onBack={back} disabled={busy || pending?.state === 'saving'} />
    {!saved && <CorStepIndicator stage={stage} />}
    <ScrollView key={saved ? 'result' : stage} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.body, saved && styles.result]}>
      {stage !== 1 && scanning && <>
        <Feedback message="Reading your COR…" />
        <ScheduleAction label="Cancel" onPress={cancel} />
      </>}
      {stage !== 1 && busy && !scanning && !review && <Feedback message="Checking Schedule…" />}
      {!!message && <Feedback message={message} error={!message.startsWith('Scan cancelled.')} />}
      {unconfirmed && <>
        <Feedback error message="We couldn't confirm whether these meetings were saved. Check your latest schedule before continuing." />
        <Button label="Check latest schedule" onPress={() => void reconcile()} />
        <Copy>No automatic retry will occur. Closing this draft does not cancel a server transaction.</Copy>
      </>}
      {saved ? <>
        <Copy accessibilityRole="header" style={scheduleVisual.heading}>{!result ? 'Import confirmed' : result.added === 0 ? 'No new meetings' : 'Import complete'}</Copy>
        {result ? <><Copy>Imported: {result.added}</Copy><Copy>Duplicates skipped: {result.skipped}</Copy></> :
          <Copy>This operation was committed earlier. Refresh Schedule to see the current records.</Copy>}
        <Button label="Back to schedule" onPress={finishResult} style={scheduleVisual.primary} />
      </> : stage === 1 ? <>
        <Copy accessibilityRole="header" style={scheduleVisual.heading}>Import your class schedule</Copy>
        <Copy tone="muted" style={styles.intro}>Choose your Certificate of Registration to automatically extract your class information.</Copy>
        {scanning ? <>
          <View style={styles.recommendation}>
            {reduced ? <Ionicons name="time-outline" size={34} color={colors.action} /> : <ActivityIndicator size={34} color={colors.action} />}
            <View style={styles.grow}><Copy style={styles.groupTitle}>Reading your COR…</Copy>
              <Copy tone="muted" style={scheduleVisual.secondary}>Extracting your class information.</Copy></View>
          </View>
          <Button label="Cancel" variant="secondary" onPress={cancel} style={scheduleVisual.primary} />
        </> : <>
          <Pressable accessibilityRole="button" accessibilityLabel={(message ? 'Choose another file' : 'Choose file') + ', PDF or image'}
            disabled={blocked || !corAvailable} onPress={() => void pick()}
            style={({ pressed }) => [styles.document, { backgroundColor: colors.surface, borderColor: colors.outline, opacity: blocked || !corAvailable ? 0.55 : pressed ? 0.8 : 1 }]}>
            <Ionicons name="cloud-upload-outline" size={32} color={colors.action} />
            <Copy style={scheduleVisual.sectionTitle}>{message ? 'Choose another file' : 'Choose file'}</Copy>
            <Copy tone="muted" style={scheduleVisual.secondary}>PDF or image</Copy>
          </Pressable>
          {!corAvailable && <Feedback error message="This APK cannot scan COR documents. Manual Schedule entry is still available." />}
          <View style={styles.recommendation}>
            <Ionicons name="shield-checkmark-outline" size={24} color={colors.action} />
            <View style={styles.grow}><Copy style={styles.groupTitle}>For best results</Copy>
              <Copy tone="muted" style={scheduleVisual.secondary}>Take a screenshot of your COR and crop it to include only your class schedule. This helps protect your personal information and may improve scanning accuracy.</Copy>
            </View>
          </View>
          <ScheduleAction label={privacy ? 'Hide privacy details' : 'Privacy details'} style={styles.leftAction} onPress={() => setPrivacy(v => !v)} />
          {privacy && <Copy variant="caption" tone="muted">Only reviewed meeting fields are sent to your account. The original document and raw OCR are not uploaded or saved in your account. Scanner copies are cleaned up after processing. Google ML Kit processes documents on-device and may send operational/performance metrics; COR images and recognized text are not sent to Google.</Copy>}
          <ScheduleAction label="Add class manually" style={styles.leftAction} disabled={busy} onPress={() => router.back()} />
        </>}
      </> : stage === 2 ? <>
        <Copy accessibilityRole="header" style={scheduleVisual.heading}>Review meetings</Copy>
        <Copy tone="muted" style={styles.intro}>Check your class information and select the meetings you want to import.</Copy>
        <View style={styles.reviewToolbar}>
          <Copy style={styles.selectionCount}>{drafts.length} extracted · {selected.length} selected</Copy>
          <ScheduleAction label={allCompleteSelected ? 'Clear selection' : 'Select all complete meetings'} disabled={blocked || !drafts.some(d => validDraft(d.input))}
            style={styles.selectAll} onPress={() => changeDrafts(old => old.map(d => ({ ...d, selected: !allCompleteSelected && validDraft(d.input) })))} />
        </View>
        {!drafts.length && <Copy tone="muted">No meetings left in this draft. Go back to choose another file.</Copy>}
        {drafts.map(d => <CorDraftRow key={d.id} draft={d} blocked={blocked}
          onToggle={() => changeDrafts(old => old.map(x => x.id === d.id ? { ...x, selected: !x.selected } : x))}
          onEdit={() => setEditing(d)} onRemove={() => changeDrafts(old => old.filter(x => x.id !== d.id))} />)}
        <ScheduleAction label="Choose another file" disabled={blocked} style={styles.leftAction} onPress={() => void pick()} />
      </> : review ? <CorConfirmRows {...review} open={duplicatesOpen} onToggle={() => setDuplicatesOpen(v => !v)} />
        : <ScheduleAction label="Return to review" disabled={busy} onPress={returnToReview} />}
    </ScrollView>
    {!saved && stage === 2 && <ScheduleFooter>
      <Button label={'Review ' + selected.length + ' selected'} disabled={!selected.length || blocked} onPress={() => void check()} style={scheduleVisual.primary} />
    </ScheduleFooter>}
    {!saved && stage === 3 && review && <CorImportFooter count={review.details.newMeetings} busy={busy || pending?.state === 'saving'} blocked={unconfirmed}
      onImport={() => void save()} onBack={() => router.back()} onChange={returnToReview} />}
    {editing && <DraftEditor key={editing.id} draft={editing} onClose={() => setEditing(null)} onSave={value => {
      changeDrafts(old => old.map(d => d.id === editing.id ? { ...d, input: value, selected: d.selected && validDraft(value) } : d));
      setEditing(null);
    }} />}
    {discardAction && <ScheduleConfirmation title="Discard import?" message="Your corrections, removals and selections will be lost. Nothing has been saved from this draft."
      no="No, keep editing" yes="Yes, discard import" destructive onNo={() => setDiscardAction(null)} onYes={discardAction} />}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  body: { paddingHorizontal: 20, paddingBottom: 20 },
  intro: { fontSize: 15, lineHeight: 21, marginTop: 8, marginBottom: 12 },
  groupTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  document: { paddingVertical: 32, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1.5, borderRadius: 12 },
  recommendation: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginTop: 24, marginBottom: 6 },
  leftAction: { alignSelf: 'flex-start' },
  reviewToolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginBottom: 4 },
  selectAll: { flexGrow: 1, flexShrink: 1, flexBasis: 145, paddingHorizontal: 2 },
  selectionCount: { flexGrow: 1, flexBasis: 120, fontSize: 14, lineHeight: 18, fontWeight: '600' },
  result: { alignItems: 'center', gap: 12, paddingTop: 32 },
});
