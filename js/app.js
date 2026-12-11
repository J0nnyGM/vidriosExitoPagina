document.addEventListener('DOMContentLoaded', () => {
    const WHATSAPP_NUMBER = '573044261644';

    const data = {
        services: [
            {
                id: 'ventaneria',
                badge: 'Línea Principal',
                icon: `<svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M3 4h18v16H3V4zm9 0v16M3 12h18"/></svg>`,
                title: 'Suministro e Instalación de Ventanería en Aluminio',
                summary: 'Sistemas corredizos, proyectantes, monumentales y acústicos a medida bajo norma NSR-10.',
                description: 'Diseño, fabricación e instalación de ventanería en aluminio arquitectónico para proyectos residenciales, comerciales, hoteleros e institucionales.',
                highlights: ['Sistemas 5020, 744, 8025, 7038 y 3831', 'Acabados en pintura electrostática o anodizado', 'Opciones de traslape y enganche reforzado NSR-10']
            },
            {
                id: 'templado-instalacion',
                badge: 'Obra Blanca y Fachadas',
                icon: `<svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1"/></svg>`,
                title: 'Suministro e Instalación de Vidrio Templado',
                summary: 'Divisiones de baño, puertas, vitrinas comerciales, espejos, cortavientos y fachadas flotantes.',
                description: 'Cerramientos arquitectónicos de seguridad con herrajes de precisión para espacios interiores, balcones, locales comerciales y fachadas.',
                highlights: ['Divisiones de baño y espejos a medida', 'Puertas y vitrinas comerciales', 'Fachadas flotantes, cárcamos y cortavientos']
            },
            {
                id: 'vidrios-seguridad',
                badge: 'Vidrio Arquitectónico',
                icon: `<svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>`,
                title: 'Suministro de Vidrio Templado, Laminado y Crudo',
                summary: 'Vidrios de seguridad y configuraciones acústicas (asimétricos, cámara y laminado PVB).',
                description: 'Suministro especializado de vidrio arquitectónico templado, laminado con película PVB y vidrio crudo en múltiples espesores para obra.',
                highlights: ['Espesores desde 4 mm hasta 23 mm', 'Vidrio laminado de seguridad y control UV', 'Soluciones de acristalamiento acústico']
            },
            {
                id: 'aluminio-arquitectonico',
                badge: 'Perfilería y Fachadas',
                icon: `<svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"/></svg>`,
                title: 'Suministro de Aluminio con Fines Arquitectónicos',
                summary: 'Amplio catálogo de perfilería certificada, fachadas Stick Serie 45 y paneles ACM.',
                description: 'Abastecimiento de aluminio arquitectónico y sistemas modulares con despacho protegido y logística hacia cualquier ciudad o isla del país.',
                highlights: ['Perfilería tradicional, monumental y fachada Stick', 'Paneles de Aluminio Compuesto (ACM)', 'Embalaje seguro en huacales para transporte nacional']
            },
            {
                id: 'herrajes-inox',
                badge: 'Manufactura Propia',
                icon: `<svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>`,
                title: 'Fabricación de Herrajes en Acero Inoxidable',
                summary: 'Accesorios y conectores en acero inoxidable de alta durabilidad para vidrio templado.',
                description: 'Manufactura propia de herrajes, bisagras, manijas y fijaciones en acero inoxidable ideales para ambientes urbanos, húmedos o costeros.',
                highlights: ['Alta resistencia a la corrosión y salinidad', 'Compatibilidad total con vidrio templado', 'Acabados satinados y brillantes de precisión']
            },
            {
                id: 'pintura-electrostatica',
                badge: 'Planta Propia',
                icon: `<svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"/></svg>`,
                title: 'Planta de Pintura Electrostática',
                summary: 'Acabados uniformes de alta adherencia y resistencia UV en nuestra propia planta.',
                description: 'Recubrimiento electrostático en polvo curado al horno para perfiles de aluminio, garantizando durabilidad estética y agilidad en tiempos de entrega.',
                highlights: ['Acabado negro arquitectónico de alta demanda', 'Blanco, bronce, gris grafito y tonos especiales', 'Control de calidad y curado en planta propia']
            }
        ],
        paintFinishes: [
            { id: 'negro', name: 'Negro Mate Electrostático', hex: '#18181B', badge: 'Tendencia Arquitectónica', note: 'El acabado más solicitado en proyectos modernos como Fusión 93B y KD San Fernando. Excelente estabilidad UV y estética minimalista.' },
            { id: 'blanco', name: 'Blanco Arquitectónico', hex: '#F1F5F9', badge: 'Clásico Residencial', note: 'Ideal para vivienda campestre, climas cálidos y fachadas luminosas. Alta reflectancia solar y fácil mantenimiento.' },
            { id: 'grafito', name: 'Gris Grafito / Champaña', hex: '#475569', badge: 'Contemporáneo', note: 'Tono sobrio para torres corporativas y fachadas en ladrillo o concreto a la vista.' },
            { id: 'bronce', name: 'Bronce Oscuro', hex: '#45322E', badge: 'Elegancia Cálida', note: 'Armoniza con fachadas en ladrillo tradicional y maderas arquitectónicas.' },
            { id: 'natural', name: 'Aluminio Anodizado Natural', hex: '#CBD5E1', badge: 'Metálico Satinado', note: 'Aspecto metálico limpio de gran resistencia superficial para cerramientos institucionales.' }
        ],
        acousticSteps: [
            { step: 1, title: 'UVA Estándar', level: 40, label: 'Confort Base', desc: 'Unidad de vidrio aislante estándar con cámara de aire básica para reducción inicial de ruido y transferencia térmica en zonas residenciales tranquilas.' },
            { step: 2, title: 'Vidrios Asimétricos + Más Grueso', level: 62, label: 'Atenuación Media-Alta', desc: 'Al combinar vidrios de diferente espesor se rompen las frecuencias de resonancia sonora, mejorando notablemente el aislamiento frente al tráfico urbano.' },
            { step: 3, title: 'Mayor Distancia del Perfil Espaciador', level: 78, label: 'Alto Desempeño', desc: 'Ampliar la cámara de aire mediante un perfil espaciador de mayor ancho incrementa el amortiguamiento acústico y térmico.' },
            { step: 4, title: 'Vidrio Laminado (PVB / LamiGlass)', level: 95, label: 'Máximo Aislamiento', desc: 'La incorporación de lámina acústica PVB en vidrio laminado ofrece la mayor reducción sonora del portafolio, ideal para hoteles, vías principales y oficinas.' }
        ],
        regions: [
            { id: 'bogota', name: 'Bogotá D.C.', focus: 'Torres residenciales, corporativas y vitrinas comerciales', systems: 'Proyectante 3831, Serie 45, Sistemas 5020/8025 en pintura electrostática negra y acristalamiento acústico.', projects: 'Fusión 93B, Torre 91-15, Avanti Club House, Fonttana 105, KD San Fernando, Serendipia, CRZ 2-3-4.' },
            { id: 'cundinamarca', name: 'Cundinamarca', focus: 'Condominios campestres, vivienda de descanso y conjuntos multifamiliares', systems: 'Sistemas corredizos 5020, 744 y 8025 con excelente estanqueidad al agua, divisiones de baño y espejos.', projects: 'Caminos de Igua (Ricaurte), Cabo Verde (Ricaurte), Sinsonte y Palmonova (Villeta), Bahía Solero (Villeta), Montebello (La Calera).' },
            { id: 'boyaca', name: 'Boyacá y Cobertura Nacional', focus: 'Proyectos residenciales e institucionales en clima frío y templado', systems: 'Ventanería hermética NSR-10, vidrios laminados/templados y despachos programados a obra.', projects: 'Proyecto Rústico 7-09 (Paipa, Boyacá) y suministro nacional de perfilería y vidrio.' },
            { id: 'caribe', name: 'Caribe e Insular (San Andrés)', focus: 'Hotelería y edificaciones expuestas a alta carga de viento y salinidad', systems: 'Ventanería acústica, cortavientos en vidrio templado, herrajes inoxidables y logística en huacales vía Puerto Cartagena.', projects: 'Hotel Grand Sirenis / Hansa Hotel (San Andrés Isla).' }
        ],
        systems: [
            {
                id: '5020',
                name: 'Ventana Corrediza Sistema 5020',
                shortName: 'Sistema 5020',
                category: 'Corredizos',
                useCase: 'Residencial • Alcobas y cocinas',
                maxHeight: 'Hasta 1.50 m',
                glassRange: '4 mm a 6 mm (templado / crudo)',
                leaves: '2 hasta 4 naves',
                norm: 'NSR-10 (traslape sencillo y reforzado)',
                description: 'Sistema tradicional para fabricación de ventanas corredizas y vidrios fijos en vanos de baja altura. Excelente balance entre desempeño, estética y costo.',
                features: [
                    'Apto para vanos de hasta 1.50 m según zona del proyecto.',
                    'Opción de traslape sencillo y reforzado para cumplimiento NSR-10 en Colombia.',
                    'Permite diseñar ventanas de 2 hasta 4 naves con vidrios desde 4 mm hasta 6 mm.',
                    'Disponible en pintura electrostática (ej. negro mate) y vidrio templado incoloro.'
                ],
                performance: { wind: 3, water: 3, air: 2, sound: 2 }
            },
            {
                id: '744',
                name: 'Puerta Ventana / Corrediza Sistema 744',
                shortName: 'Sistema 744',
                category: 'Corredizos',
                useCase: 'Residencial • Alcobas y salidas bajas',
                maxHeight: 'Hasta 1.90 m',
                glassRange: '4 mm a 8 mm',
                leaves: '2 hasta 6 naves (2 y 3 rieles)',
                norm: 'NSR-10 (enganche reforzado)',
                description: 'Sistema tradicional para ventanas y puertas de altura media-baja cuyo perfil inferior (sillar) cuenta con inclinación optimizada para evacuar agua lluvia.',
                features: [
                    'Fabricación de puertas y ventanas de hasta 1.90 m según zona del proyecto.',
                    'Sillar o perfil inferior diseñado con altura e inclinación para evacuación de agua.',
                    'Incluye divisores horizontales para modular y reducir áreas de vidrio.',
                    'Marcos de 2 y 3 rieles para diseños de 2 hasta 6 naves con vidrios de 4 mm a 8 mm.'
                ],
                performance: { wind: 3, water: 3, air: 2, sound: 2 }
            },
            {
                id: '8025',
                name: 'Puerta Ventana / Corrediza Sistema 8025',
                shortName: 'Sistema 8025',
                category: 'Corredizos',
                useCase: 'Residencial • Salas y habitaciones',
                maxHeight: 'Hasta 2.10 m',
                glassRange: 'Según especificación estructural',
                leaves: '2 hasta 6 naves (2 y 3 rieles)',
                norm: 'NSR-10 (enganche reforzado)',
                description: 'Sistema corredizo para alturas medias con sobresaliente reducción acústica (4/5) gracias a su sellado perimetral y opción de pisador interior.',
                features: [
                    'Alturas medias de hasta 2.10 m para salas, terrazas y habitaciones.',
                    'Reducción acústica destacada (nivel 4/5) con sellado perimetral.',
                    'Riel inferior para evacuación de agua y opción de pisador interior para evitar tropiezos.',
                    'Divisor horizontal de nave y configuraciones de 2 hasta 6 naves en 2 y 3 rieles.'
                ],
                performance: { wind: 3, water: 3, air: 2, sound: 4 }
            },
            {
                id: '7038',
                name: 'Puerta Corrediza Monumental 7038',
                shortName: 'Monumental 7038',
                category: 'Corredizos',
                useCase: 'Residencial e Institucional • Grandes vanos',
                maxHeight: 'Hasta 2.40 m',
                glassRange: 'Alta especificación',
                leaves: '2 hasta 6 naves (2 y 3 rieles)',
                norm: 'NSR-10 (perfiles centrales y refuerzos)',
                description: 'Sistema robusto para puertas corredizas de alturas media-altas con refuerzos estructurales contra viento y desempeño superior en todas las variables.',
                features: [
                    'Alturas media-altas de hasta 2.40 m para uso residencial e institucional.',
                    'Dos tipos de riel inferior: empotrado (interior/institucional) e inclinado (exterior).',
                    'Perfiles centrales y refuerzos que garantizan alta resistencia al viento (4/5).',
                    'Equilibrio superior (4/5) en viento, agua, aire y reducción acústica.'
                ],
                performance: { wind: 4, water: 4, air: 4, sound: 4 }
            },
            {
                id: '3831',
                name: 'Ventana Proyectante Sistema 3831',
                shortName: 'Proyectante 3831',
                category: 'Proyectantes y Fachadas',
                useCase: 'Residencial e Institucional • Fachadas y oficinas',
                maxHeight: 'Modular según fachada',
                glassRange: '4 mm hasta 23 mm',
                leaves: 'Proyectante + vidrios fijos',
                norm: 'Sellos perimetrales de hermeticidad',
                description: 'Sistema versátil para ventanas proyectantes y vidrios fijos con 8 tipos de pisa vidrios que permiten instalar vidrios simples, laminados o acústicos de hasta 23 mm.',
                features: [
                    'Admite espesores de vidrio desde 4 mm hasta 23 mm cambiando el pisa vidrio.',
                    '8 tipos de pisa vidrios que se acoplan al diseño de fachadas y otros cerramientos.',
                    'Sellos perimetrales que favorecen la hermeticidad térmica y acústica.',
                    'Opción de instalación con persianas fijas para uso en cocina.'
                ],
                performance: { wind: 2, water: 2, air: 2, sound: 2 }
            },
            {
                id: 'serie45',
                name: 'Fachada Stick Serie 45',
                shortName: 'Fachada Stick Serie 45',
                category: 'Proyectantes y Fachadas',
                useCase: 'Institucional y Comercial • Muros cortina',
                maxHeight: 'Grandes cerramientos multipiso',
                glassRange: 'Piel de vidrio o aluminio a la vista',
                leaves: 'Modular prefabricada en planta',
                norm: 'Cargas de inercia y movimientos sísmicos',
                description: 'Sistema de fachada modular prefabricado en planta con desempeño máximo (5/5) para resolver grandes cerramientos arquitectónicos.',
                features: [
                    'Estética disponible en Piel de Vidrio o Aluminio a la Vista.',
                    'Sistema flexible que permite ajustes precisos en obra y optimiza tiempos de montaje.',
                    'Diseñada para asumir cambios dimensionales por sismos o deformación de losas.',
                    'Calificación 5/5 en resistencia al viento, agua, aire y reducción acústica.'
                ],
                performance: { wind: 5, water: 5, air: 5, sound: 5 }
            },
            {
                id: 'acm',
                name: 'Paneles de Aluminio Compuesto (ACM)',
                shortName: 'Paneles ACM',
                category: 'Revestimientos y Vidrio',
                useCase: 'Revestimientos interiores y exteriores',
                maxHeight: 'Modulación arquitectónica a medida',
                glassRange: 'Panel compuesto ligero',
                leaves: 'Revestimiento de fachadas',
                norm: 'Alta resistencia a torsión e intemperie',
                description: 'Paneles arquitectónicos ligeros de gran durabilidad, aislamiento térmico y resistencia frente al agua, corrosión e impacto.',
                features: [
                    'Ideal para revestimientos y decoración en interiores y exteriores.',
                    'Alta resistencia a la torsión, impacto, agua, corrosión e intemperie.',
                    'Propiedades de aislamiento térmico para mayor confort interior.',
                    'Peso ligero frente a materiales tradicionales que agiliza el montaje en obra.'
                ],
                performance: null
            },
            {
                id: 'acustico',
                name: 'Acristalamiento Acústico y Vidrio de Seguridad',
                shortName: 'Vidrio Acústico & Seguridad',
                category: 'Revestimientos y Vidrio',
                useCase: 'Hoteles, vías principales, baños y vitrinas',
                maxHeight: 'Fabricación a medida',
                glassRange: 'Templado, Laminado PVB y Cámara Asimétrica',
                leaves: 'Integrable en 8025, 7038, 3831 y Serie 45',
                norm: 'Seguridad y confort acústico certificado',
                description: 'Soluciones de vidrio templado, laminado PVB y unidades de vidrio aislante asimétricas para reducir ruido exterior y garantizar protección física.',
                features: [
                    'Configuración escalonada desde UVA estándar hasta laminado acústico PVB.',
                    'Vidrio templado de seguridad para puertas, divisiones de baño, vitrinas y cortavientos.',
                    'Mayor confort climático y reducción de ruido urbano o aeroportuario.',
                    'Respaldado por experiencia comprobada en proyectos hoteleros y torres urbanas.'
                ],
                performance: null
            }
        ],
        projects: [
            {
                name: 'AVANTI CLUB HOUSE',
                image: 'assets/img/projects/avanti-club-house.jpg',
                work: 'Suministro e instalación de ventanería en aluminio, divisiones de baño, fachada flotante, espejos y puertas en vidrio templado.',
                location: 'Bogotá D.C.',
                region: 'Bogotá',
                builder: 'Restaura Constructora',
                year: 'Proyecto Destacado',
                tags: ['Fachada Flotante', 'Ventanería', 'Vidrio Templado']
            },
            {
                name: 'HOTEL GRAND SIRENIS (HANSA HOTEL)',
                image: 'assets/img/projects/hotel-grand-sirenis.jpg',
                work: 'Suministro e instalación de ventanería acústica, espejos, divisiones de baño, puertas, cárcamos y cortavientos, con logística marítima en huacales vía Cartagena.',
                location: 'San Andrés Isla',
                region: 'Nacional',
                builder: 'Hitos Urbanos',
                year: '2023 – 2024',
                tags: ['Ventanería Acústica', 'Cortavientos', 'Logística Nacional']
            },
            {
                name: 'FUSIÓN 93B (TORRES 1 Y 2)',
                image: 'assets/img/projects/fusion-93b.jpg',
                work: 'Suministro e instalación de ventanería en aluminio sistema proyectante con acabado en pintura electrostática negra y divisiones de baño.',
                location: 'Bogotá D.C. (Chapinero)',
                region: 'Bogotá',
                builder: 'Proyectos y Construcciones Damasco',
                year: '2024 – 2025',
                tags: ['Sistema Proyectante', 'Pintura Electrostática Negra', 'Divisiones de Baño']
            },
            {
                name: 'KD SAN FERNANDO (ETAPAS 1 Y 2)',
                image: 'assets/img/projects/kd-san-fernando.jpg',
                work: 'Suministro e instalación de ventanería en aluminio Sistema 5020 con acabado en pintura electrostática negra, vidrio templado 5 mm incoloro y puertas en vidrio templado.',
                location: 'Bogotá D.C.',
                region: 'Bogotá',
                builder: 'Promotora KD San Fernando',
                year: '2024 – 2025',
                tags: ['Sistema 5020', 'Pintura Electrostática Negra', 'Vidrio Templado 5mm']
            },
            {
                name: 'EDIFICIO FONTTANA 105',
                image: 'assets/img/projects/fonttana-105.jpg',
                work: 'Suministro e instalación de ventanería en aluminio, divisiones de baño, espejos y puertas en vidrio templado.',
                location: 'Bogotá D.C.',
                region: 'Bogotá',
                builder: 'CGR Constructores',
                year: 'Proyecto Destacado',
                tags: ['Ventanería', 'Puertas Vidrio Templado', 'Espejos']
            },
            {
                name: 'EDIFICIOS CRZ 2-3-4',
                image: 'assets/img/projects/edificios-crz-2-3-4.png',
                work: 'Suministro e instalación de ventanería, divisiones de baño, espejos y puertas en vidrio templado.',
                location: 'Bogotá D.C.',
                region: 'Bogotá',
                builder: 'Constructora Torres de los Andes',
                year: 'Proyecto Destacado',
                tags: ['Ventanería', 'Divisiones de Baño', 'Vidrio Templado']
            },
            {
                name: 'MONTEBELLO',
                image: 'assets/img/projects/montebello.jpg',
                work: 'Suministro e instalación de ventanería en aluminio, divisiones de baño, espejos y puertas en vidrio templado.',
                location: 'La Calera, Cundinamarca',
                region: 'Cundinamarca',
                builder: 'Tramontana Constructora',
                year: 'Proyecto Destacado',
                tags: ['Ventanería', 'Divisiones de Baño', 'Puertas Templadas']
            },
            {
                name: 'PALMONOVA & SINSONTE',
                image: 'assets/img/projects/palmonova.png',
                work: 'Suministro e instalación de ventanería en aluminio (incluyendo Torres A, B, C, D y zonas comunales en Sinsonte, Batara y Eufonia), divisiones de baño y espejos.',
                location: 'Villeta, Cundinamarca',
                region: 'Cundinamarca',
                builder: 'Ambientti Constructora Inmobiliaria S.A.',
                year: '2021 – 2023',
                tags: ['Ventanería Residencial', 'Zonas Comunales', 'Espejos']
            },
            {
                name: 'CABO VERDE RICAURTE',
                image: 'assets/img/projects/cabo-verde-ricaurte.jpg',
                work: 'Suministro e instalación de ventanería en aluminio, divisiones de baño, espejos y puertas en vidrio templado para Cabo Verde Praia y Riveira.',
                location: 'Ricaurte, Cundinamarca',
                region: 'Cundinamarca',
                builder: 'Oikos Constructora',
                year: 'Proyecto Destacado',
                tags: ['Ventanería', 'Divisiones de Baño', 'Vidrio Templado']
            },
            {
                name: 'BAHÍA SOLERO',
                image: 'assets/img/projects/bahia-solero.jpg',
                work: 'Suministro e instalación de ventanería, divisiones de baño y espejos para las etapas Málaga y Torrosa.',
                location: 'Villeta, Cundinamarca',
                region: 'Cundinamarca',
                builder: 'Oikos Constructora',
                year: 'Proyecto Destacado',
                tags: ['Ventanería Residencial', 'Divisiones de Baño', 'Espejos']
            },
            {
                name: 'CAMINOS DE IGUA',
                image: 'assets/img/projects/caminos-de-igua.jpg',
                work: 'Fabricación, suministro e instalación de ventanería en aluminio, espejos y divisiones de baño para conjunto de casas.',
                location: 'Ricaurte, Cundinamarca',
                region: 'Cundinamarca',
                builder: 'Urbark S.A.S.',
                year: '2019 – 2025',
                tags: ['Fabricación e Instalación', 'Ventanería', 'Divisiones de Baño']
            },
            {
                name: 'TORRE 91-15 CD',
                image: null,
                logoFallback: 'assets/img/clients/hitos-urbanos.svg',
                work: 'Suministro e instalación de cierre de ventanería desde sótano 1 a piso 5 y puertas en vidrio en vitrinas comerciales de piso 1 y sótano 1.',
                location: 'Bogotá D.C.',
                region: 'Bogotá',
                builder: 'Hitos Urbanos',
                year: '2024 – 2025',
                tags: ['Cierre de Ventanería', 'Vitrinas Comerciales', 'Puertas en Vidrio']
            },
            {
                name: 'RÚSTICO 7-09',
                image: null,
                logoFallback: null,
                work: 'Suministro e instalación integral de ventanería arquitectónica en aluminio para proyecto residencial y turístico.',
                location: 'Paipa, Boyacá',
                region: 'Nacional',
                builder: 'Rústico Construcciones S.A.S.',
                year: '2019 – 2021',
                tags: ['Ventanería en Aluminio', 'Clima Frío', 'Cumplimiento NSR-10']
            },
            {
                name: 'SERENDIPIA (CHAPINERO ALTO)',
                image: null,
                logoFallback: 'assets/img/clients/fores.png',
                work: 'Suministro e instalación de ventanería en aluminio, divisiones de baño y espejos.',
                location: 'Bogotá D.C.',
                region: 'Bogotá',
                builder: 'Fores Formas + Espacios',
                year: 'Proyecto Destacado',
                tags: ['Ventanería', 'Divisiones de Baño', 'Espejos']
            }
        ],
        clients: [
            { name: 'OIKOS CONSTRUCTORA', logoUrl: 'assets/img/clients/oikos.svg', darkBg: false },
            { name: 'AMBIENTTI CONSTRUCTORA', logoUrl: 'assets/img/clients/ambientti.png', darkBg: true },
            { name: 'CONSTRUCTORA BOLÍVAR', logoUrl: 'assets/img/clients/bolivar.png', darkBg: false },
            { name: 'AMARILO', logoUrl: 'assets/img/clients/amarilo.svg', darkBg: true },
            { name: 'HITOS URBANOS', logoUrl: 'assets/img/clients/hitos-urbanos.svg', darkBg: false },
            { name: 'DAMASCO PROYECTOS', logoUrl: 'assets/img/clients/damasco.svg', darkBg: true },
            { name: 'CGR CONSTRUCTORES', logoUrl: 'assets/img/clients/cgr.png', darkBg: false },
            { name: 'TRAMONTANA CONSTRUCTORA', logoUrl: 'assets/img/clients/tramontana.png', darkBg: false },
            { name: 'RESTAURA CONSTRUCTORA', logoUrl: 'assets/img/clients/restaura.png', darkBg: false },
            { name: 'URBARK', logoUrl: 'assets/img/clients/urbark.png', darkBg: false },
            { name: 'FORES FORMAS + ESPACIOS', logoUrl: 'assets/img/clients/fores.png', darkBg: false },
            { name: 'SKANDIA', logoUrl: 'assets/img/clients/skandia.webp', darkBg: false }
        ],
        moreClients: [
            'Constructora Torres de los Andes',
            'Rústico Construcciones S.A.S.',
            'Constructum',
            'Dynamo Constructora',
            'Constructora Poliobras S.A.S.',
            'Promotora KD San Fernando',
            'Grand Sirenis San Andrés',
            'Avanti Club House',
            'UrbaMares'
        ]
    };

    // ==================== MULTI-PAGE ROUTER ====================
    const pages = document.querySelectorAll('.page-content');
    const navLinks = document.querySelectorAll('.nav-link');
    const mobileMenu = document.getElementById('mobile-menu');
    const mobileMenuBtn = document.getElementById('mobile-menu-button');
    let countersAnimated = false;

    const validPages = new Set(['inicio', 'nosotros', 'servicios', 'sistemas', 'proyectos', 'contacto']);

    function showPage(pageId, updateHash = true) {
        const targetPage = validPages.has(pageId) ? pageId : 'inicio';
        pages.forEach(p => p.classList.add('hidden'));
        const activeEl = document.getElementById(`page-${targetPage}`);
        if (activeEl) {
            activeEl.classList.remove('hidden');
        }

        navLinks.forEach(link => {
            link.classList.toggle('active', link.dataset.target === targetPage);
        });

        if (updateHash && window.location.hash !== `#${targetPage}`) {
            history.replaceState(null, '', `#${targetPage}`);
        }

        if ((targetPage === 'nosotros' || targetPage === 'inicio') && !countersAnimated) {
            document.querySelectorAll('[data-counter-target]').forEach(animateCounter);
            countersAnimated = true;
        }

        mobileMenu.classList.add('hidden');
        mobileMenuBtn.setAttribute('aria-expanded', 'false');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    document.addEventListener('click', (e) => {
        const link = e.target.closest('[data-target]');
        if (!link) return;
        e.preventDefault();
        showPage(link.dataset.target);
    });

    window.addEventListener('hashchange', () => {
        const hash = window.location.hash.replace('#', '');
        if (validPages.has(hash)) {
            showPage(hash, false);
        }
    });

    mobileMenuBtn.addEventListener('click', () => {
        const isHidden = mobileMenu.classList.toggle('hidden');
        mobileMenuBtn.setAttribute('aria-expanded', String(!isHidden));
    });

    function animateCounter(el) {
        const target = Number(el.dataset.counterTarget);
        const prefix = el.dataset.prefix || '';
        const suffix = el.dataset.suffix || '';
        const duration = 900;
        const start = performance.now();
        function step(now) {
            const p = Math.min((now - start) / duration, 1);
            const eased = 1 - Math.pow(1 - p, 3);
            el.textContent = `${prefix}${Math.round(target * eased)}${suffix}`;
            if (p < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    }

    // ==================== RANDOM FEATURED PROJECT SPOTLIGHT ====================
    // Selects a real-photo project randomly on each reload (never repeats immediate previous via sessionStorage)
    const photographedProjects = data.projects.filter(p => Boolean(p.image));

    function pickRandomProject(excludeName = null) {
        const pool = photographedProjects.filter(p => p.name !== excludeName);
        const list = pool.length ? pool : photographedProjects;
        return list[Math.floor(Math.random() * list.length)];
    }

    function renderSpotlightInto(containerId, project) {
        const el = document.getElementById(containerId);
        if (!el || !project) return;
        el.innerHTML = `
            <div class="bg-white rounded-3xl shadow-lg border border-slate-200/80 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
                <div class="lg:col-span-6 relative bg-slate-900 min-h-[260px] sm:min-h-[320px]">
                    <img src="${project.image}" alt="${project.name}" class="w-full h-full object-cover absolute inset-0">
                    <div class="absolute inset-0 bg-gradient-to-t from-[#0B1F3A]/80 via-transparent to-transparent"></div>
                    <div class="absolute top-4 left-4 flex flex-wrap gap-2">
                        <span class="px-3 py-1 rounded-full text-xs font-bold bg-white/95 text-[#0B1F3A] shadow-sm">${project.location}</span>
                        <span class="px-3 py-1 rounded-full text-xs font-bold bg-[#F5B800] text-[#0B1F3A] shadow-sm">${project.year}</span>
                    </div>
                </div>
                <div class="lg:col-span-6 p-6 sm:p-9 flex flex-col justify-between">
                    <div>
                        <span class="text-xs font-bold uppercase tracking-wider text-[#1565C0]">Algunos de Nuestros Proyectos</span>
                        <h3 class="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] mt-1 mb-1">${project.name}</h3>
                        <p class="text-sm font-semibold text-slate-500 mb-4">Construye: ${project.builder}</p>
                        <p class="text-slate-600 leading-relaxed mb-5">${project.work}</p>
                        <div class="flex flex-wrap gap-2 mb-6">
                            ${project.tags.map(t => `<span class="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700">${t}</span>`).join('')}
                        </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-100">
                        <button type="button" class="shuffle-project-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs sm:text-sm font-bold transition-colors">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                            <span>Mostrar otro proyecto</span>
                        </button>
                        <button type="button" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#1565C0] text-white text-xs sm:text-sm font-bold transition-colors" data-target="proyectos">
                            <span>Ver portafolio de obras →</span>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    let currentSpotlight = pickRandomProject(sessionStorage.getItem('ve_last_featured_project'));
    sessionStorage.setItem('ve_last_featured_project', currentSpotlight.name);

    function refreshSpotlights() {
        renderSpotlightInto('home-spotlight-container', currentSpotlight);
        renderSpotlightInto('projects-spotlight-container', currentSpotlight);
    }
    refreshSpotlights();

    document.addEventListener('click', (e) => {
        if (e.target.closest('.shuffle-project-btn')) {
            currentSpotlight = pickRandomProject(currentSpotlight.name);
            sessionStorage.setItem('ve_last_featured_project', currentSpotlight.name);
            refreshSpotlights();
        }
    });

    // ==================== HOME SUMMARY SERVICES & SYSTEMS ====================
    const featuredServicesGrid = document.getElementById('featured-services-grid');
    featuredServicesGrid.innerHTML = data.services.slice(0, 3).map(s => `
        <article class="modern-card bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm">
            <div class="w-12 h-12 rounded-xl bg-blue-50 text-[#1565C0] flex items-center justify-center border border-blue-100 mb-4">
                ${s.icon}
            </div>
            <h3 class="text-lg font-bold text-[#0B1F3A] mb-2">${s.title}</h3>
            <p class="text-sm text-slate-600 leading-relaxed">${s.summary}</p>
        </article>
    `).join('');

    // ==================== NOSOTROS: REGIONAL COVERAGE INTERACTIVE ====================
    const regionTabs = document.getElementById('region-tabs');
    const regionDetail = document.getElementById('region-detail');

    function renderRegionDetail(regionId) {
        const reg = data.regions.find(r => r.id === regionId) || data.regions[0];
        regionTabs.innerHTML = data.regions.map(r => `
            <button type="button" data-region-id="${r.id}" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${r.id === reg.id ? 'bg-[#0B1F3A] text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">
                ${r.name}
            </button>
        `).join('');

        regionDetail.innerHTML = `
            <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                    <span class="text-xs font-bold uppercase tracking-wider text-[#1565C0]">Enfoque de Obra</span>
                    <p class="text-sm font-semibold text-[#0B1F3A] mt-1.5">${reg.focus}</p>
                </div>
                <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                    <span class="text-xs font-bold uppercase tracking-wider text-[#1565C0]">Sistemas Recomendados</span>
                    <p class="text-sm text-slate-700 mt-1.5">${reg.systems}</p>
                </div>
                <div class="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/70">
                    <span class="text-xs font-bold uppercase tracking-wider text-amber-800">Obras Representativas</span>
                    <p class="text-sm text-slate-700 mt-1.5">${reg.projects}</p>
                </div>
            </div>
        `;
    }

    regionTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-region-id]');
        if (btn) renderRegionDetail(btn.dataset.regionId);
    });
    renderRegionDetail('bogota');

    // ==================== SERVICIOS: FULL LIST + PAINT SIMULATOR + ACOUSTIC EXPLORER ====================
    const servicesGrid = document.getElementById('services-grid');
    servicesGrid.innerHTML = data.services.map(service => `
        <article class="modern-card bg-white rounded-2xl p-6 sm:p-7 border border-slate-200/80 shadow-sm flex flex-col justify-between">
            <div>
                <div class="flex items-center justify-between gap-3 mb-5">
                    <div class="w-12 h-12 rounded-xl bg-blue-50 text-[#1565C0] flex items-center justify-center border border-blue-100">
                        ${service.icon}
                    </div>
                    <span class="text-xs font-semibold uppercase tracking-wider px-3 py-1 rounded-full bg-slate-100 text-slate-600">${service.badge}</span>
                </div>
                <h3 class="text-xl font-bold text-[#0B1F3A] mb-2.5 leading-snug">${service.title}</h3>
                <p class="text-slate-600 text-sm leading-relaxed mb-5">${service.description}</p>
            </div>
            <ul class="space-y-2 pt-4 border-t border-slate-100">
                ${service.highlights.map(item => `
                    <li class="flex items-start gap-2 text-xs sm:text-sm text-slate-700">
                        <span class="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#F5B800] flex-shrink-0"></span>
                        <span>${item}</span>
                    </li>
                `).join('')}
            </ul>
        </article>
    `).join('');

    // Paint Finish Simulator
    const paintButtons = document.getElementById('paint-buttons');
    const paintPreview = document.getElementById('paint-preview');

    function renderPaintFinish(finishId) {
        const fin = data.paintFinishes.find(f => f.id === finishId) || data.paintFinishes[0];
        paintButtons.innerHTML = data.paintFinishes.map(f => `
            <button type="button" data-finish-id="${f.id}" class="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all ${f.id === fin.id ? 'border-[#1565C0] bg-blue-50/70 shadow-sm' : 'border-slate-200 bg-white hover:border-slate-300'}">
                <span class="w-5 h-5 rounded-full border border-slate-300 flex-shrink-0" style="background-color:${f.hex};"></span>
                <span class="text-xs sm:text-sm font-semibold text-[#0B1F3A]">${f.name}</span>
            </button>
        `).join('');

        paintPreview.innerHTML = `
            <div class="rounded-2xl p-6 border border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center gap-6">
                <div class="w-40 h-28 rounded-xl border-8 shadow-inner bg-gradient-to-br from-sky-100/80 to-white flex items-center justify-center relative flex-shrink-0" style="border-color:${fin.hex};">
                    <div class="w-1.5 h-full" style="background-color:${fin.hex};"></div>
                    <span class="absolute bottom-1.5 right-2 text-[10px] font-bold text-slate-500">PERFIL AL</span>
                </div>
                <div>
                    <span class="inline-block text-[11px] font-bold uppercase tracking-wider text-[#1565C0] bg-blue-100/70 px-2.5 py-0.5 rounded-full mb-2">${fin.badge}</span>
                    <h4 class="text-lg font-extrabold text-[#0B1F3A]">${fin.name}</h4>
                    <p class="text-sm text-slate-600 mt-1 leading-relaxed">${fin.note}</p>
                </div>
            </div>
        `;
    }
    paintButtons.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-finish-id]');
        if (btn) renderPaintFinish(btn.dataset.finishId);
    });
    renderPaintFinish('negro');

    // Acoustic Optimization Interactive Stepper
    const acousticStepsEl = document.getElementById('acoustic-steps');
    const acousticDetailEl = document.getElementById('acoustic-detail');

    function renderAcousticStep(stepNum) {
        const current = data.acousticSteps.find(s => s.step === Number(stepNum)) || data.acousticSteps[0];
        acousticStepsEl.innerHTML = data.acousticSteps.map(s => `
            <button type="button" data-step="${s.step}" class="text-left p-4 rounded-2xl border transition-all ${s.step === current.step ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-md' : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'}">
                <span class="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold mb-2 ${s.step === current.step ? 'bg-[#F5B800] text-[#0B1F3A]' : 'bg-slate-100 text-slate-700'}">${s.step}</span>
                <div class="font-bold text-sm">${s.title}</div>
                <div class="text-xs mt-0.5 ${s.step === current.step ? 'text-blue-200' : 'text-slate-500'}">${s.label}</div>
            </button>
        `).join('');

        acousticDetailEl.innerHTML = `
            <div class="bg-slate-50 rounded-2xl p-5 border border-slate-200/80">
                <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h4 class="font-bold text-[#0B1F3A]">Nivel ${current.step}: ${current.title}</h4>
                    <span class="text-xs font-bold text-[#1565C0]">Índice de atenuación relativa: ${current.level}%</span>
                </div>
                <div class="w-full h-3 bg-slate-200 rounded-full overflow-hidden mb-3">
                    <div class="h-full bg-gradient-to-r from-[#1565C0] to-[#F5B800] rounded-full transition-all duration-500" style="width:${current.level}%"></div>
                </div>
                <p class="text-sm text-slate-600 leading-relaxed">${current.desc}</p>
            </div>
        `;
    }
    acousticStepsEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-step]');
        if (btn) renderAcousticStep(btn.dataset.step);
    });
    renderAcousticStep(1);

    // ==================== SISTEMAS: GRID + COMPARATOR + ADVISOR + MODAL ====================
    const systemsGrid = document.getElementById('systems-grid');
    const systemFilterBtns = document.querySelectorAll('.system-filter-btn');
    let performanceChart = null;

    function buildMiniDots(score) {
        return Array.from({ length: 5 }, (_, i) => `<span class="perf-dot ${i < score ? 'bg-[#1565C0]' : 'bg-slate-200'}"></span>`).join('');
    }

    function renderSystems(filter = 'all') {
        const list = filter === 'all' ? data.systems : data.systems.filter(s => s.category === filter);
        systemsGrid.innerHTML = list.map(sys => `
            <article class="modern-card bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between">
                <div>
                    <div class="flex items-center justify-between gap-2 mb-3">
                        <span class="text-xs font-bold uppercase tracking-wider text-[#1565C0] bg-blue-50 px-3 py-1 rounded-full">${sys.category}</span>
                        <span class="text-xs font-semibold text-slate-500">${sys.maxHeight}</span>
                    </div>
                    <h3 class="text-lg sm:text-xl font-bold text-[#0B1F3A] mb-1.5">${sys.name}</h3>
                    <p class="text-xs font-medium text-amber-800 bg-amber-50 inline-block px-2.5 py-0.5 rounded-md mb-3">${sys.useCase}</p>
                    <p class="text-sm text-slate-600 leading-relaxed">${sys.description}</p>
                    ${sys.performance ? `
                        <div class="mt-4 pt-4 border-t border-slate-100 space-y-2">
                            <div class="flex items-center justify-between text-xs text-slate-600">
                                <span>Resistencia al viento</span>
                                <div class="flex items-center gap-1">${buildMiniDots(sys.performance.wind)}<span class="ml-1 font-bold text-slate-800">${sys.performance.wind}/5</span></div>
                            </div>
                            <div class="flex items-center justify-between text-xs text-slate-600">
                                <span>Estanqueidad al agua</span>
                                <div class="flex items-center gap-1">${buildMiniDots(sys.performance.water)}<span class="ml-1 font-bold text-slate-800">${sys.performance.water}/5</span></div>
                            </div>
                            <div class="flex items-center justify-between text-xs text-slate-600">
                                <span>Reducción acústica</span>
                                <div class="flex items-center gap-1">${buildMiniDots(sys.performance.sound)}<span class="ml-1 font-bold text-slate-800">${sys.performance.sound}/5</span></div>
                            </div>
                        </div>
                    ` : `
                        <div class="mt-4 pt-4 border-t border-slate-100">
                            <p class="text-xs text-slate-600 bg-slate-50 rounded-xl p-3"><strong>Norma / Uso:</strong> ${sys.norm}</p>
                        </div>
                    `}
                </div>
                <button type="button" class="system-detail-btn mt-5 w-full py-2.5 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#1565C0] text-white text-sm font-semibold transition-colors" data-id="${sys.id}">
                    Ver Ficha Técnica y Desempeño
                </button>
            </article>
        `).join('');

        document.querySelectorAll('.system-detail-btn').forEach(btn => {
            btn.addEventListener('click', () => openSystemModal(btn.dataset.id));
        });
    }

    systemFilterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            systemFilterBtns.forEach(b => {
                b.classList.remove('bg-[#0B1F3A]', 'text-white', 'shadow-sm');
                b.classList.add('bg-white', 'text-slate-600', 'border', 'border-slate-200');
            });
            btn.classList.remove('bg-white', 'text-slate-600', 'border', 'border-slate-200');
            btn.classList.add('bg-[#0B1F3A]', 'text-white', 'shadow-sm');
            renderSystems(btn.dataset.filter);
        });
    });

    // Interactive System Comparator
    const compareSelectA = document.getElementById('compare-a');
    const compareSelectB = document.getElementById('compare-b');
    const compareResult = document.getElementById('compare-result');
    const comparableSystems = data.systems.filter(s => s.performance);

    if (compareSelectA && compareSelectB) {
        const opts = comparableSystems.map(s => `<option value="${s.id}">${s.shortName}</option>`).join('');
        compareSelectA.innerHTML = opts;
        compareSelectB.innerHTML = opts;
        compareSelectA.value = '5020';
        compareSelectB.value = '8025';

        function renderComparison() {
            const sysA = comparableSystems.find(s => s.id === compareSelectA.value) || comparableSystems[0];
            const sysB = comparableSystems.find(s => s.id === compareSelectB.value) || comparableSystems[1];

            const rows = [
                { label: 'Categoría', a: sysA.category, b: sysB.category },
                { label: 'Altura Máxima', a: sysA.maxHeight, b: sysB.maxHeight },
                { label: 'Espesor de Vidrio', a: sysA.glassRange, b: sysB.glassRange },
                { label: 'Configuración', a: sysA.leaves, b: sysB.leaves },
                { label: 'Resistencia al Viento', a: `${sysA.performance.wind} / 5`, b: `${sysB.performance.wind} / 5` },
                { label: 'Estanqueidad al Agua', a: `${sysA.performance.water} / 5`, b: `${sysB.performance.water} / 5` },
                { label: 'Impermeabilidad al Aire', a: `${sysA.performance.air} / 5`, b: `${sysB.performance.air} / 5` },
                { label: 'Reducción Acústica', a: `${sysA.performance.sound} / 5`, b: `${sysB.performance.sound} / 5` }
            ];

            compareResult.innerHTML = `
                <div class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                    <table class="w-full text-left text-xs sm:text-sm">
                        <thead class="bg-slate-50 border-b border-slate-200">
                            <tr>
                                <th class="py-3 px-4 font-bold text-slate-500">Especificación</th>
                                <th class="py-3 px-4 font-extrabold text-[#0B1F3A]">${sysA.shortName}</th>
                                <th class="py-3 px-4 font-extrabold text-[#1565C0]">${sysB.shortName}</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${rows.map(r => `
                                <tr>
                                    <td class="py-2.5 px-4 font-medium text-slate-500">${r.label}</td>
                                    <td class="py-2.5 px-4 font-semibold text-slate-800">${r.a}</td>
                                    <td class="py-2.5 px-4 font-semibold text-slate-800">${r.b}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }
        compareSelectA.addEventListener('change', renderComparison);
        compareSelectB.addEventListener('change', renderComparison);
        renderComparison();
    }

    // Technical Advisor
    const advisorForm = document.getElementById('advisor-form');
    const advisorResult = document.getElementById('advisor-result');
    if (advisorForm) {
        advisorForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const space = document.getElementById('adv-space').value;
            const height = document.getElementById('adv-height').value;
            const priority = document.getElementById('adv-priority').value;

            let recommended = [];
            let note = '';

            if (space === 'fachada') {
                recommended = ['serie45', '3831', 'acm'];
                note = 'Para fachadas institucionales o comerciales, la Fachada Stick Serie 45 ofrece máximo desempeño (5/5) ante viento, agua, aire y sismos, combinable con Proyectante 3831 y Paneles ACM.';
            } else if (priority === 'acustica') {
                recommended = height === 'alta' ? ['7038', 'acustico'] : ['8025', 'acustico'];
                note = 'Recomendamos perfilería de alto sellado perimetral (4/5 en acústica) combinada con vidrio asimétrico o laminado PVB para máxima atenuación de ruido.';
            } else if (height === 'alta') {
                recommended = ['7038', 'serie45'];
                note = 'Para vanos altos de hasta 2.40 m, la Puerta Corrediza Monumental 7038 garantiza rigidez estructural NSR-10 y excelente hermeticidad.';
            } else if (height === 'media') {
                recommended = space === 'alcoba' ? ['744', '8025'] : ['8025', '7038'];
                note = 'En alturas medias (1.90 m a 2.10 m), los sistemas 744 y 8025 aseguran correcta evacuación de agua y cumplimiento NSR-10.';
            } else if (space === 'cocina') {
                recommended = ['3831', '5020'];
                note = 'La Ventana Proyectante 3831 permite integrar persianas fijas para cocina, mientras el Sistema 5020 es una opción corrediza práctica para vanos de hasta 1.50 m.';
            } else {
                recommended = ['5020', '744'];
                note = 'Para alcobas y vanos estándar, los sistemas 5020 y 744 equilibran cumplimiento NSR-10, estética y eficiencia presupuestal.';
            }

            const matched = recommended.map(id => data.systems.find(s => s.id === id)).filter(Boolean);
            const waText = encodeURIComponent(`Hola Vidrios Éxito, su Asesor Técnico me recomendó: ${matched.map(s => s.shortName).join(', ')}. Quisiera asesoría para mi proyecto.`);

            advisorResult.classList.remove('hidden');
            advisorResult.innerHTML = `
                <div class="bg-[#0B1F3A] text-white rounded-2xl p-6 mt-4">
                    <span class="text-xs font-bold uppercase tracking-wider text-[#F5B800]">Recomendación Sugerida</span>
                    <p class="text-sm text-blue-100 mt-1.5 mb-4">${note}</p>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                        ${matched.map(s => `
                            <div class="bg-white/10 rounded-xl p-3.5 border border-white/10">
                                <div class="font-bold text-sm">${s.name}</div>
                                <div class="text-xs text-blue-200 mt-0.5">${s.maxHeight} • ${s.glassRange}</div>
                                <button type="button" class="adv-open-sys mt-2 text-xs font-bold text-[#F5B800] hover:underline" data-id="${s.id}">Ver ficha técnica →</button>
                            </div>
                        `).join('')}
                    </div>
                    <a href="https://wa.me/${WHATSAPP_NUMBER}?text=${waText}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 bg-[#F5B800] hover:bg-amber-400 text-[#0B1F3A] font-bold text-xs sm:text-sm px-5 py-2.5 rounded-xl transition-colors">
                        Cotizar esta recomendación por WhatsApp
                    </a>
                </div>
            `;
            advisorResult.querySelectorAll('.adv-open-sys').forEach(b => b.addEventListener('click', () => openSystemModal(b.dataset.id)));
        });
    }

    // ==================== PROYECTOS: GRID + FILTER + SEARCH + REAL PHOTOS ====================
    const projectsGrid = document.getElementById('projects-grid');
    const projectFilterBtns = document.querySelectorAll('.project-filter-btn');
    const projectSearchInput = document.getElementById('project-search');
    let activeRegion = 'all';

    function renderProjects() {
        const query = (projectSearchInput?.value || '').trim().toLowerCase();
        const filtered = data.projects.filter(p => {
            const matchRegion = activeRegion === 'all' || p.region === activeRegion;
            const matchSearch = !query ||
                p.name.toLowerCase().includes(query) ||
                p.builder.toLowerCase().includes(query) ||
                p.location.toLowerCase().includes(query) ||
                p.work.toLowerCase().includes(query);
            return matchRegion && matchSearch;
        });

        if (filtered.length === 0) {
            projectsGrid.innerHTML = `<div class="col-span-full text-center py-12 bg-white rounded-2xl border border-slate-200 text-slate-500">No se encontraron proyectos con ese criterio de búsqueda.</div>`;
            return;
        }

        projectsGrid.innerHTML = filtered.map(project => {
            const mediaHtml = project.image
                ? `
                <div class="relative h-52 overflow-hidden bg-slate-200">
                    <img src="${project.image}" alt="${project.name}" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500">
                    <div class="absolute inset-0 bg-gradient-to-t from-[#0B1F3A]/85 via-[#0B1F3A]/15 to-transparent"></div>
                    <span class="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/95 text-[#0B1F3A] shadow-sm">${project.location}</span>
                    <div class="absolute bottom-3 left-3 right-3 text-white">
                        <p class="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">${project.builder}</p>
                        <h3 class="text-lg font-bold leading-tight">${project.name}</h3>
                    </div>
                </div>
                `
                : `
                <div class="relative h-52 bg-gradient-to-br from-[#0B1F3A] to-[#154580] p-5 flex flex-col justify-between text-white overflow-hidden">
                    <div class="flex items-center justify-between gap-2">
                        <span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/95 text-[#0B1F3A]">${project.location}</span>
                        <span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#F5B800] text-[#0B1F3A]">${project.year}</span>
                    </div>
                    <div class="flex items-center justify-between gap-3">
                        <div>
                            <p class="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">${project.builder}</p>
                            <h3 class="text-xl font-extrabold leading-tight mt-0.5">${project.name}</h3>
                        </div>
                        ${project.logoFallback ? `<img src="${project.logoFallback}" alt="${project.builder}" class="h-10 max-w-[90px] object-contain bg-white/95 rounded-lg p-1.5 flex-shrink-0">` : ''}
                    </div>
                </div>
                `;

            return `
            <article class="modern-card bg-white rounded-2xl overflow-hidden border border-slate-200/80 shadow-sm cursor-pointer group flex flex-col" data-project-name="${project.name}">
                ${mediaHtml}
                <div class="p-5 flex flex-col flex-grow justify-between">
                    <p class="text-sm text-slate-600 leading-relaxed">${project.work}</p>
                    <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                        <span class="text-slate-500 font-medium">${project.year}</span>
                        <span class="text-[#1565C0] font-bold group-hover:translate-x-1 transition-transform">Ver detalle →</span>
                    </div>
                </div>
            </article>
            `;
        }).join('');

        projectsGrid.querySelectorAll('article[data-project-name]').forEach(card => {
            card.addEventListener('click', () => {
                const proj = data.projects.find(p => p.name === card.dataset.projectName);
                if (proj) openProjectModal(proj);
            });
        });
    }

    projectFilterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            projectFilterBtns.forEach(b => {
                b.classList.remove('bg-[#0B1F3A]', 'text-white', 'shadow-sm');
                b.classList.add('bg-white', 'text-slate-600', 'border', 'border-slate-200');
            });
            btn.classList.remove('bg-white', 'text-slate-600', 'border', 'border-slate-200');
            btn.classList.add('bg-[#0B1F3A]', 'text-white', 'shadow-sm');
            activeRegion = btn.dataset.region;
            renderProjects();
        });
    });

    if (projectSearchInput) {
        projectSearchInput.addEventListener('input', renderProjects);
    }

    // ==================== CLIENT LOGOS MARQUEE + GRID ====================
    const logoContainer = document.getElementById('logo-container');
    const marqueeClients = [...data.clients, ...data.clients];
    logoContainer.innerHTML = marqueeClients.map(client => `
        <div class="client-logo-card flex-shrink-0 mx-3 px-6 py-4 rounded-2xl border shadow-sm flex items-center justify-center h-20 min-w-[190px] ${client.darkBg ? 'bg-[#0B1F3A] border-[#16345C]' : 'bg-white border-slate-200/80'}" title="${client.name}">
            <img src="${client.logoUrl}" alt="${client.name}">
        </div>
    `).join('');

    const moreClientsList = document.getElementById('more-clients-badges');
    if (moreClientsList) {
        moreClientsList.innerHTML = data.moreClients.map(name => `
            <span class="px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-700 shadow-sm">${name}</span>
        `).join('');
    }

    // ==================== MODALS ====================
    const modal = document.getElementById('modal');
    const modalBody = document.getElementById('modal-body');
    const modalClose = document.getElementById('modal-close');

    function openModal() {
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }

    function closeModal() {
        modal.classList.add('hidden');
        document.body.style.overflow = '';
    }

    modalClose.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeModal(); });

    function openSystemModal(systemId) {
        const sys = data.systems.find(s => s.id === systemId);
        if (!sys) return;
        const waText = encodeURIComponent(`Hola Vidrios Éxito, me interesa recibir información o cotización del sistema: ${sys.name}.`);
        modalBody.innerHTML = `
            <div class="pr-6">
                <span class="inline-block text-xs font-bold uppercase tracking-wider text-[#1565C0] bg-blue-50 px-3 py-1 rounded-full mb-2">${sys.category}</span>
                <h3 class="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] mb-2">${sys.name}</h3>
                <p class="text-slate-600 text-sm sm:text-base mb-5">${sys.description}</p>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5 text-xs">
                <div class="bg-slate-50 border border-slate-200/70 rounded-xl p-3"><span class="text-slate-400 block">Altura / Formato</span><strong class="text-slate-800">${sys.maxHeight}</strong></div>
                <div class="bg-slate-50 border border-slate-200/70 rounded-xl p-3"><span class="text-slate-400 block">Vidrio</span><strong class="text-slate-800">${sys.glassRange}</strong></div>
                <div class="bg-slate-50 border border-slate-200/70 rounded-xl p-3"><span class="text-slate-400 block">Configuración</span><strong class="text-slate-800">${sys.leaves}</strong></div>
                <div class="bg-slate-50 border border-slate-200/70 rounded-xl p-3"><span class="text-slate-400 block">Normativa</span><strong class="text-slate-800">${sys.norm}</strong></div>
            </div>
            <ul class="space-y-2 mb-6">
                ${sys.features.map(f => `<li class="flex items-start gap-2.5 text-sm text-slate-700"><span class="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#1565C0] flex-shrink-0"></span><span>${f}</span></li>`).join('')}
            </ul>
            ${sys.performance ? `
                <div class="bg-slate-50 rounded-2xl p-4 border border-slate-200/70 mb-6">
                    <h4 class="text-sm font-bold text-[#0B1F3A] mb-3 text-center">Niveles de Desempeño (Escala 1 a 5)</h4>
                    <div class="chart-container"><canvas id="performanceChart"></canvas></div>
                </div>
            ` : ''}
            <div class="flex flex-col sm:flex-row gap-3">
                <a href="https://wa.me/${WHATSAPP_NUMBER}?text=${waText}" target="_blank" rel="noopener noreferrer" class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-5 rounded-xl text-center text-sm transition-colors">Cotizar por WhatsApp</a>
                <button type="button" onclick="document.getElementById('modal-close').click()" data-target="contacto" class="flex-1 bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] font-bold py-3 px-5 rounded-xl text-center text-sm transition-colors">Ir a Contacto</button>
            </div>
        `;
        openModal();

        if (sys.performance && typeof Chart !== 'undefined') {
            const ctx = document.getElementById('performanceChart').getContext('2d');
            if (performanceChart) performanceChart.destroy();
            performanceChart = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: ['Resistencia al Viento', 'Estanqueidad al Agua', 'Impermeabilidad al Aire', 'Reducción Acústica'],
                    datasets: [{
                        data: [sys.performance.wind, sys.performance.water, sys.performance.air, sys.performance.sound],
                        backgroundColor: ['#0B1F3A', '#1565C0', '#3B82F6', '#F5B800'],
                        borderRadius: 8,
                        barThickness: 22
                    }]
                },
                options: {
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: { x: { beginAtZero: true, max: 5, ticks: { stepSize: 1 } }, y: { grid: { display: false } } },
                    plugins: { legend: { display: false } }
                }
            });
        }
    }

    function openProjectModal(project) {
        const waText = encodeURIComponent(`Hola Vidrios Éxito, vi el proyecto "${project.name}" en su portafolio y me gustaría cotizar una obra similar.`);
        modalBody.innerHTML = `
            ${project.image ? `<img src="${project.image}" alt="${project.name}" class="w-full h-64 sm:h-72 object-cover rounded-2xl mb-5">` : ''}
            <div class="flex flex-wrap items-center gap-2 mb-2">
                <span class="px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-[#1565C0]">${project.location}</span>
                <span class="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800">${project.year}</span>
            </div>
            <h3 class="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] mb-1">${project.name}</h3>
            <p class="text-sm font-semibold text-slate-500 mb-4">Construye / Aliado: ${project.builder}</p>
            <p class="text-slate-700 leading-relaxed mb-5">${project.work}</p>
            <div class="flex flex-wrap gap-2 mb-6">
                ${project.tags.map(t => `<span class="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700">${t}</span>`).join('')}
            </div>
            <a href="https://wa.me/${WHATSAPP_NUMBER}?text=${waText}" target="_blank" rel="noopener noreferrer" class="block w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-5 rounded-xl text-center text-sm transition-colors">
                Consultar Solución Similar por WhatsApp
            </a>
        `;
        openModal();
    }

    // ==================== CONTACTO: INTERACTIVE QUOTE CHECKLIST & FORM ====================
    const quoteTags = document.querySelectorAll('.quote-tag-btn');
    const messageEl = document.getElementById('message');
    const selectedQuoteTags = new Set();

    quoteTags.forEach(btn => {
        btn.addEventListener('click', () => {
            const tag = btn.dataset.tag;
            if (selectedQuoteTags.has(tag)) {
                selectedQuoteTags.delete(tag);
                btn.classList.remove('bg-[#0B1F3A]', 'text-white', 'border-[#0B1F3A]');
                btn.classList.add('bg-white', 'text-slate-700', 'border-slate-200');
            } else {
                selectedQuoteTags.add(tag);
                btn.classList.remove('bg-white', 'text-slate-700', 'border-slate-200');
                btn.classList.add('bg-[#0B1F3A]', 'text-white', 'border-[#0B1F3A]');
            }
            if (selectedQuoteTags.size > 0 && !messageEl.value.trim()) {
                messageEl.value = `Requiero cotización para: ${Array.from(selectedQuoteTags).join(', ')}.`;
            }
        });
    });

    const contactForm = document.getElementById('contact-form');
    const formFeedback = document.getElementById('form-feedback');
    const sendWhatsappFormBtn = document.getElementById('send-whatsapp-form');

    function getFormValues() {
        return {
            name: document.getElementById('name').value.trim(),
            company: document.getElementById('company').value.trim(),
            email: document.getElementById('email').value.trim(),
            phone: document.getElementById('phone').value.trim(),
            service: document.getElementById('service-type').value,
            message: messageEl.value.trim(),
            tags: Array.from(selectedQuoteTags)
        };
    }

    contactForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const vals = getFormValues();
        if (!vals.name || !vals.email || !vals.message) {
            formFeedback.innerHTML = `<div class="p-3 rounded-xl bg-red-50 text-red-700 text-sm font-medium border border-red-200">Por favor complete los campos requeridos.</div>`;
            return;
        }
        formFeedback.innerHTML = `
            <div class="p-4 rounded-xl bg-emerald-50 text-emerald-800 text-sm border border-emerald-200">
                <strong>¡Mensaje enviado!</strong> Gracias, ${vals.name}. Nos pondremos en contacto pronto. También puede enviarlo directo por WhatsApp para respuesta inmediata.
            </div>
        `;
        contactForm.reset();
        selectedQuoteTags.clear();
        quoteTags.forEach(b => {
            b.classList.remove('bg-[#0B1F3A]', 'text-white', 'border-[#0B1F3A]');
            b.classList.add('bg-white', 'text-slate-700', 'border-slate-200');
        });
    });

    sendWhatsappFormBtn.addEventListener('click', () => {
        const vals = getFormValues();
        const extras = vals.tags.length ? `\nRequerimientos seleccionados: ${vals.tags.join(', ')}` : '';
        const text = encodeURIComponent(
            `Hola Vidrios Éxito S.A.S.,\nNombre: ${vals.name || 'No especificado'}\nConstructora/Empresa: ${vals.company || 'Particular'}\nTeléfono: ${vals.phone || 'No especificado'}\nLínea de interés: ${vals.service}${extras}\nDetalle: ${vals.message || 'Solicito asesoría y cotización.'}`
        );
        window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${text}`, '_blank', 'noopener,noreferrer');
    });

    // Initial boot
    renderSystems('all');
    renderProjects();
    const initialHash = window.location.hash.replace('#', '');
    showPage(validPages.has(initialHash) ? initialHash : 'inicio', false);
});
