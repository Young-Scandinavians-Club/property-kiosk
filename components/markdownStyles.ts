import { Platform } from 'react-native';

// Premium Markdown stylesheet
export const markdownStyles = {
  body: { color: '#3f3f46', fontSize: 17, lineHeight: 28 },
  strong: { fontWeight: '700' as const, color: '#18181b' },
  paragraph: { marginTop: 0, marginBottom: 16 },
  heading2: {
    color: '#18181b',
    fontSize: 20,
    fontWeight: '700' as const,
    marginTop: 16,
    marginBottom: 8,
  },
  blockquote: {
    backgroundColor: '#fafafa',
    borderLeftColor: '#1381fd',
    borderLeftWidth: 4,
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  list_item: { marginBottom: 6 },
  bullet_list: { marginBottom: 16 },
  code_inline: {
    backgroundColor: '#f4f4f5',
    color: '#18181b',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '600' as const,
  },
};
