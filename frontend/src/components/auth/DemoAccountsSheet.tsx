import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Sheet } from '@/components/layout';
import { Rise } from '@/components/motion';
import { Tap } from '@/components/ui';
import { DEMO_ACCOUNTS } from '@/lib/constants';
import { colors, fonts, radius, space } from '@/theme';

export type DemoAccount = (typeof DEMO_ACCOUNTS)[number];

// Sample accounts for demos, kept out of the way behind a link on the sign-in screen.
export function DemoAccountsSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (a: DemoAccount) => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Demo accounts">
      <Text style={styles.intro}>Sample accounts with data already filled in. Choose one to sign in.</Text>
      <View style={styles.list}>
        {/* The sheet slides up; its rows follow in a quick stagger (replays each time it opens). */}
        {DEMO_ACCOUNTS.map((a, i) => (
          <Rise key={a.email} index={i} delay={120} distance={8}>
            <Tap
              onPress={() => onPick(a)}
              scaleTo={0.99}
              accessibilityRole="button"
              accessibilityLabel={`Sign in as ${a.label}, ${a.email}`}
              style={[styles.row, i < DEMO_ACCOUNTS.length - 1 && styles.rowBorder]}
            >
              <View style={styles.icon}>
                <Ionicons name={a.icon} size={18} color={colors.forest} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{a.label}</Text>
                <Text style={styles.email}>{a.email}</Text>
              </View>
              <Ionicons name="arrow-forward" size={18} color={colors.forestSoft} />
            </Tap>
          </Rise>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  intro: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.text, marginBottom: space.lg },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 64 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 21, color: colors.ink },
  email: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.muted, marginTop: 1 },
});
