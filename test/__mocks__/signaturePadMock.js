// Stand-in for components/SignaturePad in tests: real drawing needs touch
// gestures, so pressing this "signs" with a plausible stroke.
const React = require('react');
const { Pressable, Text } = require('react-native');

exports.SignaturePad = function SignaturePadMock({ onChange }) {
  return React.createElement(
    Pressable,
    {
      accessibilityLabel: 'Draw signature',
      onPress: () =>
        onChange({
          strokes: ['M0 0 L1 1 L2 2 L3 3 L4 4 L5 5 L6 6'],
          width: 300,
          height: 180,
        }),
    },
    React.createElement(Text, null, 'pad')
  );
};
