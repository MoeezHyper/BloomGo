import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Dispatch, SetStateAction, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';
import { Animated, presets, Skeleton } from '@/components/motion';
import { Img, T, Tap } from '@/components/ui';
import { useWide } from '@/hooks/useWide';
import { api, appendPhoto } from '@/lib/api';
import { colors, fonts, radius } from '@/theme';
import { Note } from './parts';

export const MAX_PHOTOS = 4;

const WRONG_TYPE = 'Please choose JPEG, PNG or WebP photos.';

// Garden photos: taken with the camera or chosen from the gallery, uploaded straight away.
// `onChange` is a state setter: an upload adds to the photos there are when it finishes, so one
// removed meanwhile stays removed. Problems show under the photos, not as a toast, which would
// cover the booking footer in a desktop browser.
export function PhotoPicker({ photos, onChange, onBusy }: { photos: string[]; onChange: Dispatch<SetStateAction<string[]>>; onBusy?: (busy: boolean) => void }) {
  const [uploading, setUploading] = useState(0);
  const [problem, setProblem] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const fail = (text: string) => setProblem({ text, tone: 'error' });
  // In a desktop browser "Take photo" would just open the same file chooser, so only one button shows.
  const wide = useWide();
  const room = MAX_PHOTOS - photos.length - uploading;

  async function upload(assets: ImagePicker.ImagePickerAsset[]) {
    const picked = assets.slice(0, room);
    if (!picked.length) return;
    if (assets.length > picked.length) setProblem({ text: `Only ${MAX_PHOTOS} photos can be added, so the rest were left out.`, tone: 'info' });
    const form = new FormData();
    setUploading(picked.length);
    onBusy?.(true);
    try {
      for (const [i, a] of picked.entries()) {
        const ext = (a.mimeType || 'image/jpeg').split('/')[1] || 'jpg';
        await appendPhoto(form, 'photos', a, a.fileName || `garden-${Date.now()}-${i}.${ext}`);
      }
      const r = await api<{ photos: string[] }>('/bookings/photos', { method: 'POST', body: form });
      onChange((now) => [...now, ...r.photos].slice(0, MAX_PHOTOS));
    } catch (e: any) {
      fail(e.message);
    } finally {
      setUploading(0);
      onBusy?.(false);
    }
  }

  async function fromCamera() {
    setProblem(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return fail('Camera permission is needed to take a photo.');
      const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
      if (!r.canceled) upload(r.assets);
    } catch {
      // Phone browsers open a file chooser here, which can return other files.
      fail(Platform.OS === 'web' ? WRONG_TYPE : 'The camera couldn’t be opened. Please try again or choose a photo from your gallery.');
    }
  }

  async function fromGallery() {
    setProblem(null);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsMultipleSelection: true, selectionLimit: Math.max(1, room) });
      if (!r.canceled) upload(r.assets);
    } catch {
      // A browser's file chooser can still pick other files (e.g. "All files"); the picker rejects those.
      fail(WRONG_TYPE);
    }
  }

  return (
    <View>
      {/* skipExiting: leaving the step unmounts the grid, and its tiles go with it rather than
          fading as ghosts over the next step. A photo removed here still fades out. */}
      <LayoutAnimationConfig skipExiting>
        <View style={styles.grid}>
          {/* New photos fade in, removed ones fade out and the rest slide over. */}
          {photos.map((p, i) => (
            <Animated.View key={p} entering={presets.enter} exiting={presets.exit} layout={presets.layout} style={styles.tile}>
              <Img src={p} style={StyleSheet.absoluteFill} transition={150} accessibilityLabel={`Garden photo ${i + 1}`} />
              <Pressable
                onPress={() => {
                  setProblem(null);
                  onChange((now) => now.filter((x) => x !== p));
                }}
                hitSlop={10}
                style={styles.remove}
                accessibilityRole="button"
                accessibilityLabel={`Remove photo ${i + 1}`}
              >
                <Ionicons name="close" size={15} color={colors.white} />
              </Pressable>
            </Animated.View>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <Animated.View key={`u${i}`} entering={presets.enter} exiting={presets.exit} style={styles.tile}>
              <Skeleton height={74} radius={radius.md} style={StyleSheet.absoluteFill} />
              <View style={styles.loading}>
                <ActivityIndicator color={colors.forest} />
              </View>
            </Animated.View>
          ))}
        </View>
      </LayoutAnimationConfig>
      {room > 0 ? (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: photos.length || uploading ? 12 : 0 }}>
          {!wide && (
            <Tap onPress={fromCamera} disabled={uploading > 0} style={styles.add} scaleTo={0.97}>
              <Ionicons name="camera-outline" size={20} color={colors.forest} />
              <T style={styles.addText}>Take photo</T>
            </Tap>
          )}
          <Tap onPress={fromGallery} disabled={uploading > 0} style={styles.add} scaleTo={0.97}>
            <Ionicons name="images-outline" size={20} color={colors.forest} />
            <T style={styles.addText}>{wide ? 'Choose photos' : 'From gallery'}</T>
          </Tap>
        </View>
      ) : (
        <T variant="caption" color={colors.text} style={{ marginTop: 10 }}>You’ve added the maximum of {MAX_PHOTOS} photos.</T>
      )}
      {problem && <Note tone={problem.tone} text={problem.text} style={{ marginTop: 10 }} />}
      <T variant="caption" style={{ marginTop: 8 }}>
        <T variant="caption" color={colors.text} style={{ fontFamily: fonts.semibold }}>{photos.length}/{MAX_PHOTOS} photos</T> · JPEG, PNG or WebP up to 6 MB each
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: 74, height: 74, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  loading: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  remove: { position: 'absolute', top: 5, right: 5, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(12,26,17,0.78)', alignItems: 'center', justifyContent: 'center' },
  add: { flex: 1, height: 52, borderRadius: radius.md, borderWidth: 1.2, borderStyle: 'dashed', borderColor: colors.forestSoft, backgroundColor: colors.sageSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  addText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.forest },
});
