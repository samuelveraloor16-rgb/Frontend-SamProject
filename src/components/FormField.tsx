import { forwardRef, useCallback, useRef, useState, type ComponentRef } from 'react';
import { Pressable, TextInput, Text, View, type TextInputProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';

type FormFieldProps = TextInputProps & {
  label: string;
  error?: string | null;
};

/**
 * Campo de formulario institucional: etiqueta sentence case,
 * borde secondary que pasa a primary en foco, error inline.
 */
export const FormField = forwardRef<ComponentRef<typeof TextInput>, FormFieldProps>(function FormField(
  { label, error, style, onFocus, onBlur, secureTextEntry, ...inputProps },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const bindRef = useCallback((node: ComponentRef<typeof TextInput> | null) => {
    inputRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  }, [ref]);
  const togglePassword = () => {
    if (inputProps.editable === false) return;
    const hadFocus = inputRef.current?.isFocused();
    setPasswordVisible(value => !value);
    if (hadFocus) inputRef.current?.focus();
  };

  return (
    <View className="mb-4 w-full">
      <Text className="mb-1.5 text-[13px] font-semibold text-text">{label}</Text>
      <View style={{ position: 'relative' }}>
      <TextInput
        ref={bindRef}
        placeholderTextColor="#8A968E"
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          {
            minHeight: 52,
            borderRadius: 12,
            borderWidth: 1.5,
            borderColor: error ? '#B3261E' : focused ? colors.primary : '#D5DFD8',
            backgroundColor: '#FFFFFF',
            paddingHorizontal: 16,
            paddingVertical: 12,
            fontSize: 16,
            color: colors.text,
          },
          style,
          secureTextEntry ? { paddingRight: 64 } : null,
        ]}
        {...inputProps}
        secureTextEntry={secureTextEntry ? !passwordVisible : secureTextEntry}
      />
      {secureTextEntry && <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${passwordVisible ? 'Ocultar' : 'Mostrar'} ${label.toLocaleLowerCase('es')}`}
        accessibilityState={{ disabled: inputProps.editable === false }}
        disabled={inputProps.editable === false}
        onPress={togglePassword}
        style={{ position: 'absolute', right: 2, top: 2, bottom: 2, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons name={passwordVisible ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.primary} />
      </Pressable>}
      </View>
      {error ? (
        <Text className="mt-1.5 text-[13px] leading-5 text-[#B3261E]">{error}</Text>
      ) : null}
    </View>
  );
});
