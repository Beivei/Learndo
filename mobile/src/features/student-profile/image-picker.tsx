import { useEffect, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { Button, Copy } from '../../components/ui';
import type { ImageSlot, ImageCrop, SavedImage } from './profile-images';

export function UploadedPicture({ png, banner, height }: { png: string; banner: boolean; height: number }) {
  return <Image accessibilityLabel={banner ? 'Uploaded banner' : 'Uploaded profile picture'} accessible
    source={{ uri: 'data:image/png;base64,' + png }} resizeMode="cover"
    style={{ width: banner ? '100%' : height, height, borderRadius: banner ? 14 : height / 2 }} />;
}

export function ImageChooser({ slot, saved, staged, select, active }: {
  slot: ImageSlot; saved?: SavedImage; staged?: ImageCrop; select(crop?: ImageCrop): void; active: boolean;
}) {
  const [uri, setUri] = useState(''), [crop, setCrop] = useState<ImageCrop | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [position, setPosition] = useState({ zoom: 1, x: 0.5, y: 0.5 });
  const alive = useRef(true), working = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function render(source: string, next: typeof position) {
    const { requireNativeModule } = require('expo') as typeof import('expo');
    const module = requireNativeModule<{render(uri: string, slot: string, zoom: number, x: number, y: number): Promise<ImageCrop>}>('LearnDOProfileCrop');
    const result = await module.render(source, slot, next.zoom, next.x, next.y);
    if (alive.current) { setCrop(result); setUri(source); setPosition(next); }
  }
  async function run(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true; setBusy(true); setError('');
    try { await action(); }
    catch { if (alive.current) setError('Choose a readable JPEG, PNG or WebP image up to 8 MB.'); }
    finally { working.current = false; if (alive.current) setBusy(false); }
  }
  const pick = () => run(async () => {
    const picker = require('expo-document-picker') as typeof import('expo-document-picker');
    const result = await picker.getDocumentAsync({ type: ['image/jpeg','image/png','image/webp'], copyToCacheDirectory: false });
    if (result.canceled || !alive.current) return;
    const asset = result.assets[0];
    if (!asset) throw Error('Empty selection');
    await render(asset.uri, { zoom: 1, x: 0.5, y: 0.5 });
  });
  const shown = crop ?? staged ?? saved;
  return <View style={{ gap: 6 }}>
    {shown && <UploadedPicture png={shown.png} banner={slot === 'banner'} height={slot === 'banner' ? 104 : 96} />}
    {crop && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {([['Zoom in','zoom',0.5],['Zoom out','zoom',-0.5],['Left','x',-0.25],['Right','x',0.25],['Up','y',-0.25],['Down','y',0.25]] as const)
        .map(([label,key,step]) => {
          const value = Math.max(key === 'zoom' ? 1 : 0, Math.min(key === 'zoom' ? 3 : 1, position[key]+step));
          return <Button key={label} label={label} variant="quiet" disabled={busy || value === position[key]}
            onPress={() => void run(() => render(uri, { ...position, [key]: value }))} />;
        })}
    </View>}
    <Button label="Choose from gallery" variant="secondary" disabled={busy} onPress={() => void pick()} />
    {shown && <Button label={slot === 'banner' ? 'Use uploaded banner' : 'Use uploaded photo'} disabled={busy || (!crop && active)}
      onPress={() => { select(crop ?? staged); setCrop(null); setUri(''); }} />}
    {crop && <Button label="Cancel crop" variant="quiet" disabled={busy} onPress={() => { setCrop(null); setUri(''); }} />}
    {!!error && <Copy tone="error" accessibilityRole="alert">{error}</Copy>}
  </View>;
}
