import { useFocusEffect } from '@react-navigation/native';
import type { ReactNode } from 'react';
import { Fragment, useCallback, useMemo, useRef, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { TruckIcon } from 'react-native-heroicons/outline';
import Markdown from 'react-native-markdown-display';

import { getSelectedProperty } from '@/api';
import type { PropertyInfo, PropertyInfoSection, PropertyInfoTab } from '@/api';
import { FindCarSection } from '@/components/FindCarSection';
import { markdownStyles } from '@/components/markdownStyles';
import { KioskScreen } from '@/components/screens/KioskScreen';
import { RulesInfoSkeleton } from '@/components/Skeleton';
import { usePropertyInfo } from '@/lib/usePropertyInfo';

/** Synthetic, client-only tab id — not part of the API's tabs list. */
const FIND_CAR_TAB_ID = 'find-a-car';

function NavButton({
  label,
  isSelected,
  onPress,
  icon,
}: {
  label: string;
  isSelected: boolean;
  onPress: () => void;
  icon?: ReactNode;
}) {
  const [pressed, setPressed] = useState(false);
  const containerStyle: StyleProp<ViewStyle> = isSelected
    ? navTabActiveStyle
    : pressed
      ? navTabPressedStyle
      : navTabDefaultStyle;

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[containerStyle, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
      {icon}
      <Text
        style={[isSelected ? navTabActiveLabelStyle : navTabDefaultLabelStyle, { flex: 1 }]}
        numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

function SectionContent({ section }: { section: PropertyInfoSection }) {
  return (
    <View className="mb-4">
      {section.title ? (
        <Text className="mb-3 text-xl font-bold tracking-tight text-zinc-900">{section.title}</Text>
      ) : null}
      <Markdown style={markdownStyles}>{section.content}</Markdown>
    </View>
  );
}

function TabContent({ tab }: { tab: PropertyInfoTab }) {
  return (
    <View className="gap-6 pb-8">
      {tab.sections.map((section, idx) => (
        <View key={idx} className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <SectionContent section={section} />
        </View>
      ))}
    </View>
  );
}

/** Fallback when tabs is empty (e.g. Clear Lake legacy data). */
function EmptyTabsContent({ info }: { info: PropertyInfo }) {
  const sections: { title: string; content: string }[] = [];

  sections.push({
    title: 'Property Overview',
    content: `**${info.name}**\n\n**Check-in:** ${info.check_in_time} \n**Check-out:** ${info.check_out_time}`,
  });

  if (info.check_in_instructions) {
    sections.push({ title: 'Check-in instructions', content: info.check_in_instructions });
  }
  if (info.check_out_instructions) {
    sections.push({ title: 'Check-out instructions', content: info.check_out_instructions });
  }
  if (info.notices) {
    sections.push({ title: 'Active Notices', content: `> ${info.notices}` });
  }
  if (info.wifi_network || info.wifi_password || info.door_code) {
    const parts: string[] = [];
    if (info.wifi_network) parts.push(`**Network:** \`${info.wifi_network}\``);
    if (info.wifi_password) parts.push(`**Password:** \`${info.wifi_password}\``);
    if (info.door_code) parts.push(`**Door code:** \`${info.door_code}\``);
    sections.push({ title: 'WiFi & Access', content: parts.join('\n\n') });
  }

  if (sections.length === 0) {
    return (
      <View className="flex-1 items-center justify-center pt-20">
        <Text className="text-lg font-medium text-zinc-400">
          No property information available.
        </Text>
      </View>
    );
  }

  return (
    <View className="gap-6 pb-8">
      {sections.map((section, idx) => (
        <View key={idx} className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <SectionContent section={section} />
        </View>
      ))}
    </View>
  );
}

export function RulesInfoScreen() {
  const property = getSelectedProperty();
  const { data: info, error, isLoading, mutate } = usePropertyInfo(property);

  const tabs = useMemo(() => info?.tabs ?? [], [info]);
  const [selectedTabId, setSelectedTabId] = useState<string | null>(null);
  const isFirstFocus = useRef(true);

  useFocusEffect(
    useCallback(() => {
      if (isFirstFocus.current) {
        isFirstFocus.current = false;
      } else {
        mutate();
      }
    }, [mutate])
  );

  const isFindCarSelected = selectedTabId === FIND_CAR_TAB_ID;
  const selectedTab = useMemo(
    () =>
      tabs.find((t) => t.id === selectedTabId) ?? (isFindCarSelected ? null : (tabs[0] ?? null)),
    [tabs, selectedTabId, isFindCarSelected]
  );

  if (isLoading) {
    return (
      <KioskScreen title="Rules & info">
        <RulesInfoSkeleton />
      </KioskScreen>
    );
  }

  if (error || !info) {
    return (
      <KioskScreen title="Rules & info">
        <View className="mb-2 flex-1 items-center justify-center gap-6 px-6">
          <View className="mb-2 h-16 w-16 items-center justify-center rounded-full bg-red-100">
            <Text className="text-2xl">⚠️</Text>
          </View>
          <Text className="text-center text-lg text-zinc-600">
            {error instanceof Error ? error.message : 'Failed to load property information.'}
          </Text>
          <Pressable
            onPress={() => mutate()}
            className="rounded-xl bg-brand px-8 py-4 shadow-sm active:opacity-90">
            <Text className="text-lg font-bold text-white">Try again</Text>
          </Pressable>
        </View>
      </KioskScreen>
    );
  }

  const hasTabs = tabs.length > 0;

  return (
    <KioskScreen title="Rules & info">
      <View className="flex-1 flex-row">
        {/* Left nav - fixed master column */}
        <View className="w-64 flex-shrink-0 border-r border-zinc-200 pt-2">
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
            {hasTabs ? (
              <Fragment>
                {tabs.map((tab) => (
                  <NavButton
                    key={tab.id}
                    label={tab.title}
                    isSelected={selectedTab?.id === tab.id}
                    onPress={() => setSelectedTabId(tab.id)}
                  />
                ))}
              </Fragment>
            ) : (
              <View className="mb-2.5 rounded-xl bg-brand px-4 py-4 shadow-sm">
                <Text className="text-base font-bold text-white">Info</Text>
              </View>
            )}
            <NavButton
              label="Whose Car?"
              icon={<TruckIcon color={isFindCarSelected ? '#ffffff' : '#475569'} size={20} />}
              isSelected={isFindCarSelected}
              onPress={() => setSelectedTabId(FIND_CAR_TAB_ID)}
            />
          </ScrollView>
        </View>

        {/* Right content - detail view */}
        <ScrollView
          style={{ flex: 1, minWidth: 0 }}
          showsVerticalScrollIndicator={true}
          contentContainerStyle={{ padding: 24, paddingTop: 16 }}>
          <View key={isFindCarSelected ? FIND_CAR_TAB_ID : (selectedTab?.id ?? 'empty')}>
            {isFindCarSelected ? (
              <FindCarSection property={property} />
            ) : hasTabs && selectedTab ? (
              <TabContent tab={selectedTab} />
            ) : (
              <EmptyTabsContent info={info} />
            )}
          </View>
        </ScrollView>
      </View>
    </KioskScreen>
  );
}

const navTabBase = {
  marginBottom: 10,
  borderRadius: 14,
  paddingHorizontal: 16,
  paddingVertical: 17,
} as const;

const navTabActiveStyle = {
  ...navTabBase,
  backgroundColor: '#1b1b52',
  shadowColor: '#1b1b52',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.25,
  shadowRadius: 4,
  elevation: 3,
} as const;

const navTabDefaultStyle = {
  ...navTabBase,
  backgroundColor: '#f1f5f9',
} as const;

const navTabPressedStyle = {
  ...navTabBase,
  backgroundColor: '#e2e8f0',
} as const;

const navTabActiveLabelStyle = {
  fontSize: 16,
  fontWeight: '700' as const,
  color: '#ffffff',
} as const;

const navTabDefaultLabelStyle = {
  fontSize: 16,
  fontWeight: '600' as const,
  color: '#475569',
} as const;
