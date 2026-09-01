/**
 * Aviso de privacidad que va al final de cada correo, en letra chica y color
 * tenue.
 *
 * Además de cumplir con la ley mexicana, sirve para la entregabilidad: un
 * correo con mucha imagen y poco texto real tiene más probabilidad de caer en
 * promociones o spam. Este bloque sube la proporción de texto sin robarle
 * atención a la lectora.
 */

const TITULO = 'Aviso de Privacidad — ISYRA México';

const PARRAFOS = [
  'Este Aviso de Privacidad describe cómo ISYRA México, a través del sitio web isyra.com.mx, recopila, utiliza, almacena y comparte tu información personal cuando visitas nuestro sitio, utilizas nuestros servicios, realizas una compra o te comunicas con nosotros por cualquier otro medio. En conjunto, estas actividades serán denominadas los “Servicios”.',
  'Los términos “tú” y “tu” hacen referencia a la persona que utiliza los Servicios, ya sea como cliente, visitante del sitio web o cualquier otra persona cuyos datos personales hayan sido recopilados conforme a este Aviso de Privacidad.',
  'Te recomendamos leer atentamente este Aviso. Al utilizar o acceder a cualquiera de nuestros Servicios, reconoces que tus datos personales podrán ser recopilados, utilizados y tratados conforme a lo descrito en este documento. Si no estás de acuerdo con estas condiciones, te recomendamos no utilizar los Servicios.',

  'Responsable del tratamiento de los datos personales',
  'ISYRA México, a través de isyra.com.mx, es responsable del tratamiento y protección de los datos personales recopilados mediante sus Servicios.',
  'Para cualquier consulta relacionada con tus datos personales o para ejercer tus derechos, puedes comunicarte con nosotros a través de: Correo electrónico: soporte@isyra.cl',

  'Cambios en este Aviso de Privacidad',
  'Podemos actualizar este Aviso de Privacidad periódicamente para reflejar cambios en nuestras prácticas comerciales, operativas, legales o normativas. Cuando realicemos modificaciones, publicaremos la versión actualizada en isyra.com.mx e indicaremos la fecha de su última actualización.',

  'Información personal que recopilamos',
  'La información personal que recopilamos depende de la manera en que interactúas con nosotros y utilizas nuestros Servicios. Además de los usos específicos descritos en este Aviso, podemos utilizar la información recopilada para comunicarnos contigo, procesar tus compras, mejorar nuestros Servicios, cumplir con obligaciones legales, prevenir fraudes, hacer cumplir nuestros términos y proteger nuestros derechos y los de nuestros usuarios.',
  'Información que proporcionas directamente. Podemos recopilar la siguiente información: — Datos de contacto: nombre, dirección, número de teléfono y correo electrónico. — Información del pedido: nombre, dirección de facturación, dirección de envío, datos de contacto, productos adquiridos y confirmación del pago. — Información de la cuenta: nombre de usuario, contraseña y otros datos necesarios para administrar tu cuenta. — Información de atención al cliente: contenido de los mensajes, solicitudes, reclamos o comunicaciones que mantengas con nosotros. — Información proporcionada voluntariamente: opiniones, reseñas, respuestas a encuestas, fotografías o cualquier otro contenido que decidas compartir.',
  'Información sobre el uso de nuestros Servicios. Podemos recopilar automáticamente determinada información sobre tu interacción con nuestros Servicios mediante cookies, píxeles, etiquetas y tecnologías similares. Esta información puede incluir: tipo de dispositivo; sistema operativo y navegador; dirección IP; información sobre la red; páginas visitadas; productos consultados; tiempo de navegación; interacciones realizadas dentro del sitio web; sitio o anuncio desde el cual llegaste a nuestra tienda. Esta información nos permite comprender cómo se utiliza el sitio, mejorar su funcionamiento, analizar el rendimiento de nuestras campañas y ofrecer una experiencia más personalizada.',
  'Información obtenida de terceros. También podemos recibir información personal a través de terceros que prestan servicios relacionados con nuestra operación, incluyendo: Shopify, como plataforma de comercio electrónico de nuestra tienda; proveedores y procesadores de pago; empresas de logística, mensajería y transporte; plataformas de publicidad y marketing; servicios de análisis, prevención de fraude y seguridad. Los proveedores de pago pueden recopilar y procesar los datos financieros necesarios para completar una transacción. ISYRA México no almacena directamente la información completa de tus tarjetas bancarias cuando el pago es procesado por una plataforma externa.',

  'Finalidades del tratamiento de tus datos personales',
  'Prestación de los Servicios: procesar pagos y compras; preparar, gestionar y enviar pedidos; confirmar transacciones; proporcionar información de seguimiento; gestionar cambios, devoluciones, garantías o solicitudes relacionadas con una compra; crear y administrar cuentas de usuario; comunicarnos contigo sobre tu pedido.',
  'Atención al cliente: responder preguntas, solicitudes o reclamos; verificar información relacionada con una compra; brindar asistencia antes, durante y después de la entrega; mejorar nuestros canales de atención.',
  'Marketing y publicidad: enviar promociones, ofertas, novedades y comunicaciones comerciales; personalizar anuncios y contenidos; medir el rendimiento de campañas publicitarias; mostrar productos que puedan ser de tu interés. Puedes cancelar la recepción de correos promocionales utilizando el enlace de cancelación de suscripción incluido al final de cada comunicación. Aunque canceles las comunicaciones promocionales, podremos continuar enviándote mensajes necesarios para gestionar tus pedidos, pagos, entregas o solicitudes de soporte.',
  'Seguridad y prevención de fraude: detectar transacciones sospechosas; prevenir fraudes, abusos o actividades ilegales; proteger la seguridad del sitio web; verificar identidades y operaciones cuando sea necesario; defender nuestros derechos y los de nuestros clientes.',
  'Mejora de los Servicios: analizar el uso del sitio web; identificar errores técnicos; mejorar nuestros productos, contenidos y procesos; optimizar la experiencia de compra; realizar análisis estadísticos y comerciales.',

  'Cookies y tecnologías similares',
  'Utilizamos cookies y tecnologías similares para permitir el funcionamiento del sitio web, recordar tus preferencias, mantener productos en el carrito, analizar el tráfico, mejorar nuestros Servicios y personalizar anuncios. Puedes configurar tu navegador para eliminar, bloquear o rechazar determinadas cookies. Sin embargo, algunas funciones del sitio podrían no funcionar correctamente si desactivas las cookies esenciales. Para obtener más información sobre las cookies utilizadas por Shopify, puedes consultar su política de cookies en shopify.com/legal/cookies.',

  'Transferencia y divulgación de información personal',
  'Podemos compartir o transferir tu información personal únicamente cuando sea necesario para operar nuestros Servicios, cumplir con una obligación legal o proteger nuestros derechos. La información podrá ser compartida con: proveedores de plataformas de comercio electrónico; procesadores de pago; empresas de logística, transporte y mensajería; proveedores de almacenamiento y servicios tecnológicos; plataformas de marketing, publicidad y análisis; proveedores de atención al cliente; asesores legales, contables o financieros; empresas afiliadas o relacionadas con ISYRA; autoridades competentes, cuando exista una obligación legal o una solicitud válida. Estos terceros solamente podrán utilizar la información necesaria para prestar los servicios correspondientes y deberán tratarla conforme a sus propias obligaciones de privacidad y seguridad.',

  'Datos personales de menores de edad',
  'Nuestros Servicios no están dirigidos intencionalmente a menores de edad y no recopilamos deliberadamente información personal de menores sin la autorización correspondiente. Si eres padre, madre o tutor legal y consideras que un menor nos proporcionó información personal sin autorización, comunícate con nosotros a soporte@isyra.cl para solicitar su revisión o eliminación.',

  'Seguridad de la información',
  'Aplicamos medidas administrativas, técnicas y organizativas razonables para proteger la información personal contra pérdida, uso indebido, acceso no autorizado, alteración o divulgación. Sin embargo, ningún sistema de almacenamiento o transmisión de información por internet es completamente seguro. Por esta razón, no podemos garantizar una protección absoluta de los datos. Te recomendamos proteger tus contraseñas, no compartir los datos de acceso a tu cuenta y comunicarte con nosotros si detectas alguna actividad sospechosa.',

  'Conservación de la información',
  'Conservaremos tus datos personales únicamente durante el tiempo necesario para cumplir con las finalidades descritas en este Aviso de Privacidad. El periodo de conservación podrá depender de factores como: la existencia de una cuenta activa; la necesidad de completar o verificar un pedido; la atención de garantías, devoluciones o reclamos; el cumplimiento de obligaciones legales, fiscales o contables; la prevención de fraudes; la defensa de nuestros derechos. Cuando la información deje de ser necesaria, podrá ser eliminada, anonimizada o bloqueada conforme a los procedimientos aplicables.',

  'Tus derechos',
  'Puedes solicitar el ejercicio de tus derechos de acceso, rectificación, cancelación y oposición, conocidos como derechos ARCO. Estos derechos te permiten: acceder a los datos personales que conservamos sobre ti; solicitar la corrección o actualización de información incorrecta o incompleta; solicitar la cancelación o eliminación de tus datos cuando corresponda; oponerte al uso de tus datos para determinadas finalidades. También puedes solicitar la revocación del consentimiento otorgado para el tratamiento de tus datos personales o limitar el uso y divulgación de tu información.',
  'Para presentar una solicitud, envía un correo electrónico a soporte@isyra.cl indicando: tu nombre completo; el correo utilizado para realizar la compra o crear tu cuenta; el derecho que deseas ejercer; una descripción clara de tu solicitud; la información o el pedido relacionado, cuando corresponda; los documentos necesarios para verificar tu identidad, cuando sean requeridos. Analizaremos tu solicitud y responderemos conforme a los plazos y procedimientos establecidos por la legislación aplicable.',

  'Comunicaciones comerciales',
  'Puedes dejar de recibir correos electrónicos promocionales seleccionando el enlace “Cancelar suscripción” o “Unsubscribe” incluido al final de cada mensaje. También puedes solicitarlo escribiendo a soporte@isyra.cl. La cancelación de comunicaciones promocionales no impide que enviemos mensajes relacionados con pedidos, pagos, entregas, garantías, seguridad de la cuenta o solicitudes de atención al cliente.',

  'Enlaces a sitios de terceros',
  'Nuestro sitio web puede contener enlaces a páginas, plataformas o servicios administrados por terceros. No somos responsables de las prácticas de privacidad, seguridad, contenido o funcionamiento de esos sitios. Te recomendamos revisar sus respectivos avisos de privacidad antes de proporcionar información personal.',

  'Contacto',
  'Para realizar consultas sobre este Aviso de Privacidad, solicitar información sobre el tratamiento de tus datos o ejercer tus derechos, puedes comunicarte con nosotros a través de: Correo electrónico: soporte@isyra.cl',
];

module.exports = { TITULO, PARRAFOS };
