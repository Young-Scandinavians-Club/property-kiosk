import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import type { ASTNode, RenderRules } from 'react-native-markdown-display';
import Markdown from 'react-native-markdown-display';

/**
 * Markdown tuned for the Rules & info guide: larger type for reading at arm's
 * length, numbered steps as badges (the bear-wire procedure), soft dots for
 * bullets, amber "heads up" callouts for blockquotes, and inline code (used by
 * the backend for addresses and phone numbers) rendered as emphasized text
 * rather than monospace.
 */

const BODY_SIZE = 18;
const LINE_HEIGHT = 30;
const BLOCK_GAP = 14;

const styles = {
  body: { color: '#3f3f46', fontSize: BODY_SIZE, lineHeight: LINE_HEIGHT },
  strong: { fontWeight: '700' as const, color: '#18181b' },
  em: { fontStyle: 'italic' as const },
  paragraph: { marginTop: 0, marginBottom: BLOCK_GAP },
  heading1: { color: '#18181b', fontSize: 24, fontWeight: '700' as const, marginBottom: 8 },
  heading2: { color: '#18181b', fontSize: 21, fontWeight: '700' as const, marginBottom: 8 },
  heading3: { color: '#18181b', fontSize: 19, fontWeight: '700' as const, marginBottom: 6 },
  bullet_list: { marginBottom: BLOCK_GAP },
  ordered_list: { marginBottom: BLOCK_GAP },
  list_item: { flexDirection: 'row' as const, marginBottom: 8 },
  blockquote: {
    backgroundColor: '#fffbeb',
    borderLeftWidth: 4,
    borderLeftColor: '#f59e0b',
    borderRadius: 14,
    marginLeft: 0,
    marginBottom: BLOCK_GAP,
    paddingHorizontal: 18,
    paddingTop: BLOCK_GAP,
  },
  code_inline: {
    borderWidth: 0,
    backgroundColor: 'transparent',
    padding: 0,
    fontFamily: undefined,
    fontWeight: '600' as const,
    color: '#18181b',
  },
  hr: { backgroundColor: '#e4e4e7', height: 1, marginVertical: 16 },
};

function nearestList(parents: ASTNode[]): ASTNode | undefined {
  return parents.find((p) => p.type === 'bullet_list' || p.type === 'ordered_list');
}

const rules: RenderRules = {
  list_item: (node, children, parents) => {
    const list = nearestList(parents);
    let marker: ReactNode;

    if (list?.type === 'ordered_list') {
      const start = Number((list.attributes as { start?: number } | undefined)?.start ?? 1);
      marker = (
        <View
          className="mr-3 h-8 w-8 items-center justify-center rounded-full bg-blue-100"
          style={{ marginTop: (LINE_HEIGHT - 32) / 2 }}>
          <Text className="text-base font-bold text-blue-800">{start + node.index}</Text>
        </View>
      );
    } else {
      marker = (
        <View
          className="ml-1 mr-4 h-2 w-2 rounded-full bg-blue-600"
          style={{ marginTop: (LINE_HEIGHT - 8) / 2 }}
        />
      );
    }

    return (
      <View key={node.key} style={styles.list_item}>
        {marker}
        <View style={{ flex: 1 }}>{children}</View>
      </View>
    );
  },
};

export function GuideMarkdown({ children }: { children: string }) {
  return (
    // Cancel the trailing block gap so cards keep even padding.
    <View style={{ marginBottom: -BLOCK_GAP }}>
      <Markdown style={styles} rules={rules}>
        {children}
      </Markdown>
    </View>
  );
}
