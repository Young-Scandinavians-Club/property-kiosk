import { Platform } from 'react-native';

// Premium Markdown stylesheet
export const markdownStyles = {
  body: { color: '#334155', fontSize: 17, lineHeight: 26 },
  strong: { fontWeight: '700' as const, color: '#0f172a' },
  paragraph: { marginTop: 0, marginBottom: 16 },
  heading2: {
    color: '#0f172a',
    fontSize: 20,
    fontWeight: '700' as const,
    marginTop: 16,
    marginBottom: 8,
  },
  blockquote: {
    backgroundColor: '#f8fafc',
    borderLeftColor: '#0284c7',
    borderLeftWidth: 4,
    padding: 12,
    borderRadius: 6,
    marginBottom: 16,
  },
  list_item: { marginBottom: 6 },
  bullet_list: { marginBottom: 16 },
  code_inline: {
    backgroundColor: '#f1f5f9',
    color: '#0f172a',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '600' as const,
  },
};
