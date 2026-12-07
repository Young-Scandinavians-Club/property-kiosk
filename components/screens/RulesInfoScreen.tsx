import { useFocusEffect } from '@react-navigation/native';
import type { ComponentType, ReactNode } from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import {
  ArrowRightIcon,
  ArrowRightStartOnRectangleIcon,
  BookOpenIcon,
  ClockIcon,
  EnvelopeIcon,
  HomeIcon,
  InformationCircleIcon,
  KeyIcon,
  LifebuoyIcon,
  MapIcon,
  MegaphoneIcon,
  MoonIcon,
  PhoneIcon,
  ShieldExclamationIcon,
  SparklesIcon,
  TruckIcon,
  UserIcon,
  WifiIcon,
} from 'react-native-heroicons/outline';
import Animated from 'react-native-reanimated';

import { getSelectedProperty } from '@/api';
import type {
  PropertyCabinMaster,
  PropertyInfo,
  PropertyInfoSection,
  PropertyInfoTab,
} from '@/api';
import { FindCarSection } from '@/components/FindCarSection';
import { GuideMarkdown } from '@/components/GuideMarkdown';
import { KioskScreen } from '@/components/screens/KioskScreen';
import { RulesInfoSkeleton } from '@/components/Skeleton';
import { Button, cardShadow } from '@/components/ui';
import { enterFade } from '@/lib/motion';
import { usePropertyInfo } from '@/lib/usePropertyInfo';

/** Synthetic, client-only tab id — not part of the API's tabs list. */
const FIND_CAR_TAB_ID = 'find-a-car';
/** How far card shadows reach beyond a card; scroll views pad by this. */
const SHADOW_BLEED = 16;
/** Shown in place of the API's tabs when it sends none (legacy data). */
const OVERVIEW_TAB_ID = 'overview';

type IconComponent = ComponentType<{ color?: string; size?: number }>;

type Tone = 'blue' | 'amber' | 'red';

const TONES: Record<Tone, { tile: string; tileActive: string; icon: string; row: string }> = {
  blue: { tile: 'bg-zinc-100', tileActive: 'bg-blue-700', icon: '#71717a', row: 'bg-blue-50' },
  amber: { tile: 'bg-amber-50', tileActive: 'bg-amber-500', icon: '#d97706', row: 'bg-amber-50' },
  red: { tile: 'bg-red-50', tileActive: 'bg-red-600', icon: '#dc2626', row: 'bg-red-50' },
};

/** Icon and accent for the tab ids the backend sends; unknown ids fall back to info. */
const TAB_META: Record<string, { icon: IconComponent; tone: Tone }> = {
  welcome: { icon: HomeIcon, tone: 'blue' },
  sleeping: { icon: MoonIcon, tone: 'blue' },
  etiquette: { icon: BookOpenIcon, tone: 'blue' },
  bears: { icon: ShieldExclamationIcon, tone: 'amber' },
  water: { icon: LifebuoyIcon, tone: 'blue' },
  parking: { icon: MapIcon, tone: 'blue' },
  cleaning: { icon: SparklesIcon, tone: 'blue' },
  checkout: { icon: ArrowRightStartOnRectangleIcon, tone: 'blue' },
  emergency: { icon: PhoneIcon, tone: 'red' },
  [OVERVIEW_TAB_ID]: { icon: InformationCircleIcon, tone: 'blue' },
  [FIND_CAR_TAB_ID]: { icon: TruckIcon, tone: 'blue' },
};

function metaFor(id: string) {
  return TAB_META[id] ?? { icon: InformationCircleIcon, tone: 'blue' as Tone };
}

// ─── Navigation ──────────────────────────────────────────────────────────────

function NavItem({
  id,
  label,
  isSelected,
  onPress,
}: {
  id: string;
  label: string;
  isSelected: boolean;
  onPress: () => void;
}) {
  const { icon: Icon, tone } = metaFor(id);
  const t = TONES[tone];

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isSelected }}
      android_ripple={{ color: 'rgba(12,105,233,0.10)' }}
      className={`min-h-[52px] flex-row items-center gap-3 overflow-hidden rounded-2xl px-3 py-2 ${
        isSelected ? t.row : 'active:bg-zinc-100'
      }`}>
      <View
        className={`h-9 w-9 items-center justify-center rounded-xl ${
          isSelected ? t.tileActive : t.tile
        }`}>
        <Icon color={isSelected ? '#ffffff' : t.icon} size={20} />
      </View>
      <Text
        numberOfLines={2}
        className={`flex-1 text-[17px] ${
          isSelected ? 'font-bold text-zinc-900' : 'font-semibold text-zinc-600'
        }`}>
        {label}
      </Text>
    </Pressable>
  );
}

function NavGroupLabel({ children }: { children: string }) {
  return (
    <Text className="mb-1 mt-2 px-3 text-xs font-bold uppercase tracking-widest text-zinc-400">
      {children}
    </Text>
  );
}

// ─── Content building blocks ─────────────────────────────────────────────────

function PageHeader({
  id,
  eyebrow,
  title,
  subtitle,
}: {
  id: string;
  eyebrow: string;
  title: string;
  subtitle?: string | undefined;
}) {
  const { icon: Icon, tone } = metaFor(id);
  return (
    <View className="mb-6 flex-row items-center gap-5">
      <View
        className={`h-16 w-16 items-center justify-center rounded-2xl ${TONES[tone].tileActive}`}>
        <Icon color="#ffffff" size={32} />
      </View>
      <View className="flex-1">
        <Text className="text-xs font-bold uppercase tracking-widest text-zinc-400">{eyebrow}</Text>
        <Text className="text-3xl font-bold tracking-tight text-zinc-900">{title}</Text>
        {subtitle ? <Text className="mt-1 text-base text-zinc-500">{subtitle}</Text> : null}
      </View>
    </View>
  );
}

function SectionCard({ section }: { section: PropertyInfoSection }) {
  return (
    <View className="rounded-3xl bg-white px-7 pb-6 pt-6" style={cardShadow}>
      {section.title ? (
        <Text className="mb-3 text-[21px] font-bold tracking-tight text-zinc-900">
          {section.title}
        </Text>
      ) : null}
      <GuideMarkdown>{section.content}</GuideMarkdown>
    </View>
  );
}

function FactTile({
  icon: Icon,
  label,
  value,
  detail,
  wide = false,
}: {
  icon: IconComponent;
  label: string;
  value: string;
  detail?: ReactNode;
  wide?: boolean;
}) {
  return (
    <View
      className="min-w-[140px] rounded-3xl bg-white px-5 py-4"
      style={[cardShadow, { flexGrow: wide ? 2 : 1, flexBasis: wide ? 220 : 140 }]}>
      <View className="mb-2 flex-row items-center gap-2">
        <Icon color="#1381fd" size={18} />
        <Text className="text-xs font-bold uppercase tracking-widest text-zinc-500">{label}</Text>
      </View>
      <Text className="text-2xl font-bold text-zinc-900" selectable>
        {value}
      </Text>
      {detail}
    </View>
  );
}

/** Check-in/out times, Wi-Fi and door code: the things guests come to look up. */
function AtAGlance({ info }: { info: PropertyInfo }) {
  return (
    <View className="mb-6 flex-row flex-wrap gap-4">
      <FactTile icon={ClockIcon} label="Check-in" value={info.check_in_time} />
      <FactTile icon={ClockIcon} label="Check-out" value={info.check_out_time} />
      {info.wifi_network || info.wifi_password ? (
        <FactTile
          wide
          icon={WifiIcon}
          label="Wi-Fi"
          value={info.wifi_network ?? 'Wi-Fi'}
          detail={
            info.wifi_password ? (
              <Text className="mt-1 text-base text-zinc-500">
                Password{'  '}
                <Text className="text-lg font-bold text-zinc-900" selectable>
                  {info.wifi_password}
                </Text>
              </Text>
            ) : null
          }
        />
      ) : null}
      {info.door_code ? <FactTile icon={KeyIcon} label="Door code" value={info.door_code} /> : null}
    </View>
  );
}

function NoticeBanner({ text }: { text: string }) {
  return (
    <View className="mb-6 flex-row gap-4 rounded-3xl bg-amber-50 px-6 py-5">
      <View className="h-10 w-10 items-center justify-center rounded-full bg-amber-100">
        <MegaphoneIcon color="#b45309" size={22} />
      </View>
      <View className="flex-1">
        <Text className="text-xs font-bold uppercase tracking-widest text-amber-700">Notice</Text>
        <Text className="mt-1 text-lg leading-7 text-amber-950">{text}</Text>
      </View>
    </View>
  );
}

function NextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Next: ${label}`}
      android_ripple={{ color: 'rgba(12,105,233,0.12)' }}
      className="mt-2 flex-row items-center justify-between overflow-hidden rounded-3xl bg-white px-6 py-5 active:bg-zinc-50"
      style={cardShadow}>
      <View>
        <Text className="text-xs font-bold uppercase tracking-widest text-zinc-400">Next</Text>
        <Text className="mt-0.5 text-xl font-bold text-zinc-900">{label}</Text>
      </View>
      <View className="h-11 w-11 items-center justify-center rounded-full bg-blue-700">
        <ArrowRightIcon color="#ffffff" size={22} />
      </View>
    </Pressable>
  );
}

// ─── Cabin Master ────────────────────────────────────────────────────────────

/** Title of the backend's emergency section that the contact card replaces. */
const CABIN_MASTER_SECTION_TITLE = 'Cabin Master';

function hasContact(c: PropertyCabinMaster | null | undefined): c is PropertyCabinMaster {
  return Boolean(c && (c.name || c.phone || c.email));
}

function ContactLine({
  icon: Icon,
  value,
  large = false,
}: {
  icon: IconComponent;
  value: string;
  large?: boolean;
}) {
  return (
    <View className="flex-row items-center gap-3">
      <View
        className={`items-center justify-center rounded-full bg-blue-50 ${large ? 'h-10 w-10' : 'h-7 w-7'}`}>
        <Icon color="#0c69e9" size={large ? 20 : 15} />
      </View>
      <Text
        selectable
        numberOfLines={1}
        className={`flex-1 font-semibold text-zinc-900 ${large ? 'text-xl' : 'text-[15px]'}`}>
        {value}
      </Text>
    </View>
  );
}

/** Always-visible contact at the foot of the navigation panel. */
function CabinMasterFooter({ contact }: { contact: PropertyCabinMaster }) {
  return (
    <View
      className="border-t border-zinc-100 px-5 pb-5 pt-4"
      accessibilityLabel="Cabin Master contact">
      <Text className="text-xs font-bold uppercase tracking-widest text-zinc-400">
        Need help? Cabin Master
      </Text>
      {contact.name ? (
        <Text className="mt-1 text-base font-bold text-zinc-900" numberOfLines={1}>
          {contact.name}
        </Text>
      ) : null}
      <View className="mt-2 gap-1.5">
        {contact.phone ? <ContactLine icon={PhoneIcon} value={contact.phone} /> : null}
        {contact.email ? <ContactLine icon={EnvelopeIcon} value={contact.email} /> : null}
      </View>
    </View>
  );
}

/** The Emergency tab's Cabin Master section, with the live name and phone. */
function CabinMasterCard({ contact }: { contact: PropertyCabinMaster }) {
  return (
    <View className="rounded-3xl bg-white px-7 py-6" style={cardShadow}>
      <View className="mb-4 flex-row items-center gap-4">
        <View className="h-12 w-12 items-center justify-center rounded-2xl bg-blue-700">
          <UserIcon color="#ffffff" size={24} />
        </View>
        <View className="flex-1">
          <Text className="text-[21px] font-bold tracking-tight text-zinc-900">
            {contact.name ?? 'Cabin Master'}
          </Text>
          <Text className="text-base text-zinc-500">
            {contact.name ? 'Cabin Master · ' : ''}For repairs, supplies or anything else at the
            cabin
          </Text>
        </View>
      </View>
      <View className="gap-3">
        {contact.phone ? <ContactLine large icon={PhoneIcon} value={contact.phone} /> : null}
        {contact.email ? <ContactLine large icon={EnvelopeIcon} value={contact.email} /> : null}
      </View>
    </View>
  );
}

/** Sections built from the legacy free-text settings when the API sends no tabs. */
function overviewSections(info: PropertyInfo): PropertyInfoSection[] {
  const sections: PropertyInfoSection[] = [];
  if (info.check_in_instructions) {
    sections.push({ title: 'Checking in', content: info.check_in_instructions });
  }
  if (info.check_out_instructions) {
    sections.push({ title: 'Checking out', content: info.check_out_instructions });
  }
  return sections;
}

// ─── Screen ──────────────────────────────────────────────────────────────────

export function RulesInfoScreen() {
  const property = getSelectedProperty();
  const { data: info, error, isLoading, mutate } = usePropertyInfo(property);

  const [selectedId, setSelectedId] = useState<string | null>(null);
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

  /** The API's tabs, or a single synthetic overview built from legacy settings. */
  const tabs = useMemo<PropertyInfoTab[]>(() => {
    if (!info) return [];
    if (info.tabs.length > 0) return [...info.tabs];
    return [{ id: OVERVIEW_TAB_ID, title: 'Overview', sections: overviewSections(info) }];
  }, [info]);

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
          <Button label="Try again" size="lg" onPress={() => mutate()} />
        </View>
      </KioskScreen>
    );
  }

  const isFindCar = selectedId === FIND_CAR_TAB_ID;
  const selectedIndex = Math.max(
    0,
    tabs.findIndex((t) => t.id === selectedId)
  );
  const selectedTab = isFindCar ? null : tabs[selectedIndex];
  const nextTab = selectedTab ? tabs[selectedIndex + 1] : undefined;
  const cabinMaster = info.cabin_master;
  const contentKey = isFindCar ? FIND_CAR_TAB_ID : (selectedTab?.id ?? 'empty');

  return (
    <KioskScreen title="Rules & info">
      <View className="flex-1 flex-row gap-6">
        {/* Navigation: one panel, grouped, so it reads as a menu rather than a stack of buttons. */}
        <View
          className="mb-4 w-72 flex-shrink-0 overflow-hidden rounded-3xl bg-white"
          style={cardShadow}>
          <ScrollView
            style={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ padding: 12, paddingBottom: 16 }}>
            <NavGroupLabel>Cabin guide</NavGroupLabel>
            <View className="gap-1">
              {tabs.map((tab) => (
                <NavItem
                  key={tab.id}
                  id={tab.id}
                  label={tab.title}
                  isSelected={!isFindCar && selectedTab?.id === tab.id}
                  onPress={() => setSelectedId(tab.id)}
                />
              ))}
            </View>

            <View className="mx-3 my-2 h-px bg-zinc-100" />
            <NavGroupLabel>Right now</NavGroupLabel>
            <NavItem
              id={FIND_CAR_TAB_ID}
              label="Whose car?"
              isSelected={isFindCar}
              onPress={() => setSelectedId(FIND_CAR_TAB_ID)}
            />
          </ScrollView>
          {hasContact(cabinMaster) ? <CabinMasterFooter contact={cabinMaster} /> : null}
        </View>

        {/* Detail. Keyed so switching tabs starts at the top and fades in. */}
        <ScrollView
          key={contentKey}
          // Bleed past the column by the shadow's reach so the scroll view
          // doesn't clip card shadows at its edges.
          style={{ flex: 1, minWidth: 0, marginHorizontal: -SHADOW_BLEED }}
          showsVerticalScrollIndicator
          contentContainerStyle={{
            paddingTop: 4,
            paddingBottom: 32,
            paddingHorizontal: SHADOW_BLEED,
          }}>
          <Animated.View entering={enterFade} style={{ maxWidth: 860 }}>
            {isFindCar ? (
              <>
                <PageHeader
                  id={FIND_CAR_TAB_ID}
                  eyebrow="Right now"
                  title="Whose car is this?"
                  subtitle="Blocked in? Filter by color or type to see whose it is and which room to knock on."
                />
                <FindCarSection property={property} />
              </>
            ) : selectedTab ? (
              <>
                <PageHeader
                  id={selectedTab.id}
                  eyebrow={
                    tabs.length > 1
                      ? `${info.name} · ${selectedIndex + 1} of ${tabs.length}`
                      : info.name
                  }
                  title={selectedTab.title}
                />

                {selectedIndex === 0 ? (
                  <>
                    {info.notices ? <NoticeBanner text={info.notices} /> : null}
                    <AtAGlance info={info} />
                  </>
                ) : null}

                <View className="gap-5">
                  {selectedTab.sections.map((section, idx) =>
                    section.title === CABIN_MASTER_SECTION_TITLE && hasContact(cabinMaster) ? (
                      <CabinMasterCard key={`${section.title}-${idx}`} contact={cabinMaster} />
                    ) : (
                      <SectionCard key={`${section.title}-${idx}`} section={section} />
                    )
                  )}
                  {nextTab ? (
                    <NextLink label={nextTab.title} onPress={() => setSelectedId(nextTab.id)} />
                  ) : null}
                </View>
              </>
            ) : null}
          </Animated.View>
        </ScrollView>
      </View>
    </KioskScreen>
  );
}
