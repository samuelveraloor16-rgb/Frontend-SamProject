import { Text, View } from 'react-native';

/**
 * Avisos de SamProject en Perfil (RF-20/RF-21).
 *
 * Las notificaciones internas (asignación, comentario, mención y vencimientos) forman parte del
 * funcionamiento normal: la bandeja las recibe siempre y no se activan ni se
 * desactivan por evento. Los avisos al teléfono todavía no son funcionales, así
 * que sus preferencias externas siguen ocultas y aquí
 * no se pide ningún permiso del sistema. Las claves y valores persistidos viven
 * en `api/preferenciasNotificaciones` y `lib/PreferenciasNotificacionesController`
 * y no se modifican desde esta pantalla.
 */
export function PreferenciasNotificaciones() {
  return <View style={{ marginTop: 28, borderTopWidth: 1, borderColor: '#DCE9DF', paddingTop: 24 }}>
    <Text accessibilityRole="header" style={{ fontFamily: 'Georgia', fontSize: 24, color: '#245B4A', marginBottom: 12 }}>Notificaciones</Text>
    <Text className="text-text mb-3">Los avisos dentro de la app no se activan ni se desactivan: cuando alguien te asigna una tarea, comenta o te menciona, el aviso queda en tu bandeja. También recibirás recordatorios de tus tareas asignadas por vencer y vencidas.</Text>
    <Text className="text-text">Los avisos al teléfono y por correo todavía no están disponibles. Tus preferencias para esos canales se conservan; no cambian los avisos internos.</Text>
  </View>;
}
