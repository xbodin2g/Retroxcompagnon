import type {
  CuratedExhibition,
  GameRecord,
  HistoricalDossier,
  QuizQuestion,
} from '../types';

export const HERO_MUSEUM_IMAGE = './src/assets/images/museum_exhibition_hero_1797499547958.jpg';

export const DEMO_GAMES: GameRecord[] = [
  {
    id: 'snes:super-castlevania-iv',
    name: 'Super Castlevania IV',
    system: 'snes',
    systemName: 'Super Nintendo',
    path: '/userdata/roms/snes/Super Castlevania IV (Europe).sfc',
    releaseYear: 1991,
    releaseDate: '19911031T000000',
    developer: 'Konami',
    publisher: 'Konami',
    genre: 'Action / Plateforme',
    players: '1',
    rating: 0.92,
    desc: "Réinterprétation ambitieuse du premier épisode NES sur 16-bits. Simon Belmont manie un fouet orientable dans huit directions et traverse des salles exploitant les rotations et zooms du Mode 7 de la Super Nintendo.",
    image: './src/assets/images/exhibit_gothic_castle_1797499547242.jpg',
    source: 'demo',
    favorite: true,
    curatorialPlate: 'castlevania',
    eraTag: 'Âge 16-bits',
  },
  {
    id: 'psx:castlevania-sotn',
    name: 'Castlevania: Symphony of the Night',
    system: 'psx',
    systemName: 'PlayStation',
    path: '/userdata/roms/psx/Castlevania - Symphony of the Night.chd',
    releaseYear: 1997,
    releaseDate: '19970320T000000',
    developer: 'Konami Computer Entertainment Tokyo',
    publisher: 'Konami',
    genre: 'Action-RPG / Metroidvania',
    players: '1',
    rating: 0.98,
    desc: "Tournant décisif de la saga réalisé par Toru Hagihara et Koji Igarashi. Abandonnant la progression linéaire par niveaux, le jeu fusionne l'exploration non linéaire inspirée de Super Metroid avec des mécaniques RPG et un château inversé.",
    source: 'demo',
    favorite: true,
    curatorialPlate: 'archival',
    eraTag: 'Ère 32-bits',
  },
  {
    id: 'snes:super-metroid',
    name: 'Super Metroid',
    system: 'snes',
    systemName: 'Super Nintendo',
    path: '/userdata/roms/snes/Super Metroid (Europe).sfc',
    releaseYear: 1994,
    releaseDate: '19940319T000000',
    developer: 'Nintendo R&D1 / Intelligent Systems',
    publisher: 'Nintendo',
    genre: 'Aventure / Exploration',
    players: '1',
    rating: 0.96,
    desc: "Chef-d'œuvre d'atmosphère réalisé par Yoshio Sakamoto sur une cartouche de 24 mégabits. Samus Aran explore la planète Zebes sans aucun dialogue, guidée uniquement par le level design, la narration environnementale et la carte interactive.",
    image: './src/assets/images/exhibit_starship_16bit_1797499549517.jpg',
    source: 'demo',
    favorite: true,
    curatorialPlate: 'metroid',
    eraTag: 'Âge 16-bits',
  },
  {
    id: 'megadrive:streets-of-rage-2',
    name: 'Streets of Rage 2',
    system: 'megadrive',
    systemName: 'Sega Mega Drive',
    path: '/userdata/roms/megadrive/Streets of Rage 2 (Europe).md',
    releaseYear: 1992,
    releaseDate: '19921220T000000',
    developer: 'Sega / Ancient',
    publisher: 'Sega',
    genre: "Beat'em up",
    players: '1-2',
    rating: 0.94,
    desc: "Développé en collaboration avec le studio Ancient de Yuzo Koshiro, ce beat'em up rivalise directement avec les bornes d'arcade Capcom grâce à ses sprites imposants, ses coups spéciaux variés et sa bande-son house/techno légendaire.",
    image: './src/assets/images/exhibit_street_brawler_1797499550672.jpg',
    source: 'demo',
    favorite: false,
    curatorialPlate: 'streetofrage',
    eraTag: 'Guerre des 16-bits',
  },
  {
    id: 'mame:after-burner-ii',
    name: 'After Burner II',
    system: 'mame',
    systemName: 'Arcade (MAME)',
    path: '/userdata/roms/mame/aburner2.zip',
    releaseYear: 1987,
    releaseDate: '19871001T000000',
    developer: 'Sega AM2 (Yu Suzuki)',
    publisher: 'Sega',
    genre: 'Shoot them up / Rail',
    players: '1',
    rating: 0.86,
    desc: "Conçu par Yu Suzuki sur la carte arcade Sega X Board à technologie Super Scaler. Son célèbre cockpit hydraulique inclinable et sa vitesse de zoom de sprites ont inspiré les cinémas dynamiques et marqué la culture pop jusqu'à Terminator 2.",
    image: './src/assets/images/exhibit_cyber_arcade_1797499548444.jpg',
    source: 'demo',
    favorite: false,
    curatorialPlate: 'afterburner',
    eraTag: 'Super Scaler Arcade',
  },
  {
    id: 'megadrive:after-burner-ii-md',
    name: 'After Burner II (Portage Mega Drive)',
    system: 'megadrive',
    systemName: 'Sega Mega Drive',
    path: '/userdata/roms/megadrive/After Burner II (Europe).md',
    releaseYear: 1990,
    releaseDate: '19900323T000000',
    developer: 'Dempa Shinbunsha',
    publisher: 'Sega',
    genre: 'Shoot them up / Rail',
    players: '1',
    rating: 0.72,
    desc: "Adaptation domestique du monstre d'arcade de Yu Suzuki. Privée de la puce matérielle de zoom de la borne X Board, la Mega Drive compense par un découpage d'images pré-calculées, illustrant les compromis techniques des portages arcade.",
    source: 'demo',
    favorite: false,
    curatorialPlate: 'archival',
    eraTag: 'Portage Arcade',
  },
  {
    id: 'neogeo:samurai-shodown-ii',
    name: 'Samurai Shodown II',
    system: 'neogeo',
    systemName: 'SNK Neo Geo',
    path: '/userdata/roms/neogeo/samsho2.zip',
    releaseYear: 1994,
    releaseDate: '19941028T000000',
    developer: 'SNK',
    publisher: 'SNK',
    genre: 'Combat 2D',
    players: '1-2',
    rating: 0.95,
    desc: "Apogée du combat à l'arme blanche sur Neo Geo MVS/AES. Alors que l'arcade privilégie les combos rapides à la Street Fighter, SNK impose la patience, la lecture de l'adversaire, les parades fatales et des zooms dynamiques de caméra.",
    image: './src/assets/images/exhibit_samurai_neogeo_1797499550192.jpg',
    source: 'demo',
    favorite: true,
    curatorialPlate: 'samurai',
    eraTag: 'Âge d’or SNK',
  },
  {
    id: 'mame:street-fighter-ii',
    name: 'Street Fighter II: The World Warrior',
    system: 'mame',
    systemName: 'Arcade (MAME)',
    path: '/userdata/roms/mame/sf2.zip',
    releaseYear: 1991,
    releaseDate: '19910206T000000',
    developer: 'Capcom',
    publisher: 'Capcom',
    genre: 'Combat 2D',
    players: '1-2',
    rating: 0.95,
    desc: "Véritable séisme mondial sur carte CPS-1 conçu par Akira Nishitani et Akira Yasuda. Il codifie le jeu de combat moderne (coups spéciaux en quart de cercle, annulations en combos, sélection de personnages asymétriques) et engendre des adaptations au cinéma.",
    source: 'demo',
    favorite: false,
    curatorialPlate: 'archival',
    eraTag: 'Révolution Arcade',
  },
  {
    id: 'megadrive:sonic-the-hedgehog',
    name: 'Sonic the Hedgehog',
    system: 'megadrive',
    systemName: 'Sega Mega Drive',
    path: '/userdata/roms/megadrive/Sonic The Hedgehog (USA, Europe).md',
    releaseYear: 1991,
    releaseDate: '19910623T000000',
    developer: 'Sonic Team (Yuji Naka / Naoto Ohshima)',
    publisher: 'Sega',
    genre: 'Plateforme',
    players: '1',
    rating: 0.91,
    desc: "Créé par Yuji Naka et Naoto Ohshima pour offrir à Sega une mascotte capable de défier Mario. Sa physique basée sur l'élan, les boucles à 360° et sa bande-son de Masato Nakamura propulsent la Mega Drive en tête aux États-Unis avant ses adaptations en séries animées et films.",
    source: 'demo',
    favorite: false,
    curatorialPlate: 'archival',
    eraTag: 'Guerre des 16-bits',
  },
  {
    id: 'snes:chrono-trigger',
    name: 'Chrono Trigger',
    system: 'snes',
    systemName: 'Super Nintendo',
    path: '/userdata/roms/snes/Chrono Trigger (USA).sfc',
    releaseYear: 1995,
    releaseDate: '19950311T000000',
    developer: 'Square (Dream Team)',
    publisher: 'Square',
    genre: 'RPG',
    players: '1',
    rating: 0.99,
    desc: "Fruit d'une alliance historique entre Hironobu Sakaguchi (Final Fantasy), Yuji Horii (Dragon Quest) et Akira Toriyama (Dragon Ball), avec la musique de Yasunori Mitsuda et Nobuo Uematsu. Il supprime les combats aléatoires et invente les fins multiples et le New Game+.",
    source: 'demo',
    favorite: true,
    curatorialPlate: 'archival',
    eraTag: 'Apogée 16-bits',
  },
  {
    id: 'psx:metal-gear-solid',
    name: 'Metal Gear Solid',
    system: 'psx',
    systemName: 'PlayStation',
    path: '/userdata/roms/psx/Metal Gear Solid (France).chd',
    releaseYear: 1998,
    releaseDate: '19980903T000000',
    developer: 'Konami Computer Entertainment Japan (Hideo Kojima)',
    publisher: 'Konami',
    genre: 'Infiltration / Action',
    players: '1',
    rating: 0.97,
    desc: "Réalisé par Hideo Kojima, ce titre démocratise le jeu d'infiltration en 3D temps réel et bouleverse la mise en scène vidéoludique par son doublage cinématographique, ses plans de caméra fixes et son bris du quatrième mur mémorable.",
    source: 'demo',
    favorite: false,
    curatorialPlate: 'archival',
    eraTag: 'Révolution 3D',
  },
  {
    id: 'pcengine:radeon-earthbound-flop',
    name: 'EarthBound (Mother 2)',
    system: 'snes',
    systemName: 'Super Nintendo',
    path: '/userdata/roms/snes/EarthBound (USA).sfc',
    releaseYear: 1994,
    releaseDate: '19940827T000000',
    developer: 'Ape Inc. / HAL Laboratory',
    publisher: 'Nintendo',
    genre: 'RPG',
    players: '1',
    rating: 0.93,
    desc: "Écrit par Shigesato Itoi avec Satoru Iwata à la programmation salvatrice. Sévère échec commercial en Occident à sa sortie en 1995 à cause d'une campagne publicitaire maladroite (« This game stinks ») et de graphismes jugés datés face à la 3D naissante, avant de devenir l'un des jeux les plus cultes de l'histoire.",
    source: 'demo',
    favorite: false,
    curatorialPlate: 'archival',
    eraTag: 'Échec puis Culte',
  },
];

export const DEMO_EXHIBITIONS: CuratedExhibition[] = [
  {
    id: 'ex-1991-turning-point',
    title: '1991 : L’année charnière où tout bascule',
    subtitle: 'Arcade, Mega Drive et Super Nintendo en collision frontale',
    axis: 'same_era',
    curatorialNote:
      "En l'espace de quelques mois en 1991, Street Fighter II réinvente les salles d'arcade, Sonic impose le rythme 16-bits chez Sega et Super Castlevania IV démontre les effets Mode 7 de Nintendo. Observer ces trois titres ensemble révèle comment l'industrie a basculé vers la maturité.",
    gameIds: [
      'mame:street-fighter-ii',
      'megadrive:sonic-the-hedgehog',
      'snes:super-castlevania-iv',
    ],
  },
  {
    id: 'ex-metroidvania-lineage',
    title: 'La naissance du Metroidvania',
    subtitle: 'De l’isolation spatiale de Zebes au château gothique de Konami',
    axis: 'game_design_evolution',
    curatorialNote:
      "Avant de devenir un genre à part entière, le terme vient directement de la rencontre entre l'exploration muette et ouverte de Super Metroid (1994) et l'architecture RPG de Castlevania: Symphony of the Night (1997). Super Castlevania IV incarne le chaînon linéaire juste avant la rupture.",
    gameIds: [
      'snes:super-castlevania-iv',
      'snes:super-metroid',
      'psx:castlevania-sotn',
    ],
  },
  {
    id: 'ex-arcade-to-home',
    title: 'Le défi impossible du portage Arcade',
    subtitle: 'Ce que les consoles 16-bits gagnaient ou perdaient face aux bornes',
    axis: 'arcade_vs_console',
    curatorialNote:
      "Comparer After Burner II sur borne Sega X Board et son portage Mega Drive montre les limites matérielles du zoom de sprites à domicile, tandis que Streets of Rage 2 prouve que les développeurs console finirent par surpasser l'arcade en créant des œuvres natives pensées pour le salon.",
    gameIds: [
      'mame:after-burner-ii',
      'megadrive:after-burner-ii-md',
      'megadrive:streets-of-rage-2',
    ],
  },
  {
    id: 'ex-flops-and-triumphs',
    title: 'Succès fulgurants & échecs incompris',
    subtitle: 'Pourquoi Chrono Trigger et EarthBound ont connu des destins opposés en 1995',
    axis: 'commercial_destiny',
    curatorialNote:
      "Sortis à la même période sur Super Nintendo, Chrono Trigger triomphe par son casting de stars et sa technique éblouissante, alors qu'EarthBound échoue commercialement aux États-Unis sous le poids d'un marketing contre-productif et d'une esthétique volontairement naïve — avant d'être réhabilité comme chef-d'œuvre.",
    gameIds: ['snes:chrono-trigger', 'pcengine:radeon-earthbound-flop'],
  },
  {
    id: 'ex-cinema-adaptations',
    title: 'Du pixel à l’écran : Cinéma, Séries & Mise en scène',
    subtitle: 'Quand le jeu vidéo cite Hollywood et finit par y être adapté',
    axis: 'media_adaptation',
    curatorialNote:
      "After Burner II apparaît dans Terminator 2, Street Fighter II et Sonic deviennent des films et séries animées, Castlevania inspire une série saluée sur Netflix, et Metal Gear Solid importe directement le montage cinématographique au cœur du gameplay.",
    gameIds: [
      'mame:after-burner-ii',
      'mame:street-fighter-ii',
      'megadrive:sonic-the-hedgehog',
      'psx:castlevania-sotn',
      'psx:metal-gear-solid',
    ],
  },
];

export const DEMO_DOSSIERS: Record<string, HistoricalDossier> = {
  'snes:super-metroid': {
    gameId: 'snes:super-metroid',
    gameName: 'Super Metroid',
    generatedAt: '2026-01-01T00:00:00.000Z',
    eraContext:
      "En mars 1994, la génération 16-bits atteint son apogée alors que la PlayStation et la Saturn se profilent déjà. Nintendo cherche à prouver qu'une cartouche 2D peut offrir une profondeur cinématographique et atmosphérique inégalée.",
    creatorsAndStudio: {
      keyCreators: ['Yoshio Sakamoto (Réalisateur)', 'Gunpei Yokoi (Producteur)', 'Kenji Yamamoto (Compositeur)'],
      studioStory:
        "Né de la collaboration entre la division Nintendo R&D1 et Intelligent Systems, le projet mobilise une petite équipe d'une quinzaine de personnes pendant près de trois ans.",
      signatureStyle:
        "Narration purement environnementale sans tutoriel textuel ni dialogues : le joueur apprend les mécaniques par l'observation de la faune de Zebes.",
    },
    graphicsAndTech: {
      hardwareNotes:
        'Première cartouche Nintendo de 24 mégabits (3 Mo), offrant un espace de stockage exceptionnel pour des arrière-plans multicouches et des sprites de boss monumentaux.',
      visualInnovations:
        'Transparencies matérielles pour les nappes de brouillard, effets de déformation thermique dans Norfair et animations fluides de la cape/armure.',
      audioNotes:
        'Kenji Yamamoto exploite la puce sonore Sony SPC700 pour composer des nappes ambiantes minimalistes et oppressantes inspirées de la science-fiction industrielle.',
    },
    gameDesignEvolution: {
      coreMechanics:
        'Carte automatique intégrée, inventaire modulaire activable à la volée, mouvements avancés cachés (Wall Jump, Shinespark) permettant le sequence breaking.',
      legacyAndInfluence:
        "Co-fondateur direct du genre « Metroidvania » avec Castlevania: Symphony of the Night et modèle absolu du level design interconnecté moderne.",
      predecessors: ['Metroid (NES, 1986)', 'Metroid II: Return of Samus (Game Boy, 1991)'],
      successors: ['Castlevania: Symphony of the Night (1997)', 'Metroid Prime (2002)', 'Hollow Knight (2017)'],
    },
    commercialFate: {
      outcome: 'succes_estime',
      verdictLabel: "Succès d'estime massif au Japon, ventes modérées à sa sortie",
      explanation:
        "Encensé par la critique mais freiné commercialement au lancement par l'arrivée imminente des consoles 32-bits et la sortie parallèle de Donkey Kong Country qui capta l'attention grand public en fin d'année.",
      salesContext: 'Environ 1,42 million d’exemplaires écoulés sur SNES, avant de devenir l’un des titres les plus célébrés de la console virtuelle et du speedrun.',
    },
    arcadeVsConsole: {
      isArcadeOrigin: false,
      comparison:
        "Œuvre 100 % pensée pour le jeu domestique à sauvegarde par batterie : à l'inverse des bornes d'arcade calibrées pour des parties courtes et intenses, Super Metroid exige une lente imprégnation solitaire.",
    },
    mediaAdaptations: {
      hasAdaptations: true,
      details:
        "Aucune adaptation cinématographique officielle malgré plusieurs projets avortés, mais une influence visuelle directe d'Alien (Ridley Scott) et une série de mangas officiels publiés au Japon.",
    },
    anecdotes: [
      {
        title: "Les animaux professeurs de Zebes",
        detail:
          "Les Etecoons et Dachoras n'existent que pour enseigner silencieusement le saut mural et la super vitesse sans afficher le moindre texte d'aide.",
        category: 'Game Design',
      },
      {
        title: 'Sauver ou abandonner les créatures à la fin',
        detail:
          "Lors du compte à rebours final d'explosion de la planète, un léger détour permet de sauver ces deux espèces, changeant imperceptiblement la trajectoire d'un minuscule point lumineux dans le générique.",
        category: 'Secret',
      },
      {
        title: "Le record d'espace mémoire",
        detail:
          "La cinématique d'ouverture parlée (« The last Metroid is in captivity... ») fut possible grâce au passage historique à 24 mégabits, inédit chez Nintendo en 1994.",
        category: 'Technique',
      },
    ],
    collectionParallels: [
      {
        targetGameId: 'psx:castlevania-sotn',
        targetGameName: 'Castlevania: Symphony of the Night',
        axis: 'game_design_evolution',
        axisLabel: 'Évolution du game design',
        connectionSummary:
          "Koji Igarashi s'inspire explicitement de l'exploration interconnectée et de la carte de Super Metroid (et de Zelda) pour transformer Castlevania en 1997.",
        contrastHighlight: 'Super Metroid reste pur action-plateforme tandis que SOTN ajoute niveaux XP et équipement RPG.',
      },
      {
        targetGameId: 'pcengine:radeon-earthbound-flop',
        targetGameName: 'EarthBound (Mother 2)',
        axis: 'same_era',
        axisLabel: 'Sortie contemporaine',
        connectionSummary:
          'Tous deux sortent en 1994 sur Super Nintendo mais souffrent d’un marché américain déjà tourné vers la 3D et les images pré-calculées.',
        contrastHighlight: 'Deux visions opposées de l’auteurisme 16-bits : science-fiction muette contre satire contemporaine bavarde.',
      },
      {
        targetGameId: 'snes:super-castlevania-iv',
        targetGameName: 'Super Castlevania IV',
        axis: 'graphics_evolution',
        axisLabel: 'Évolution graphique',
        connectionSummary:
          "Trois ans séparent ces deux phares de la SNES : on passe des démonstrations techniques Mode 7 de 1991 à une maîtrise totale des ambiances et transparences en 1994.",
        contrastHighlight: 'Progression linéaire par niveaux contre monde organique continu.',
      },
    ],
  },
  'psx:castlevania-sotn': {
    gameId: 'psx:castlevania-sotn',
    gameName: 'Castlevania: Symphony of the Night',
    generatedAt: '2026-01-01T00:00:00.000Z',
    eraContext:
      "En 1997, l'industrie ne jure que par la 3D polygonale (Final Fantasy VII, Tomb Raider). Konami prend le contre-pied total en sortant un chef-d'œuvre 2D somptueux sur PlayStation.",
    creatorsAndStudio: {
      keyCreators: ['Toru Hagihara (Réalisateur)', 'Koji Igarashi (Assistant réalisateur & Scénariste)', 'Ayami Kojima (Character design)', 'Michiru Yamane (Compositrice)'],
      studioStory:
        "Développé par Konami Computer Entertainment Tokyo en parallèle du projet 3D sur Nintendo 64, l'équipe a pu prendre des risques radicaux.",
      signatureStyle:
        "Gothique baroque raffiné porté par les illustrations d'Ayami Kojima et les orchestrations éclectiques de Michiru Yamane.",
    },
    graphicsAndTech: {
      hardwareNotes:
        "Exploite la mémoire CD-ROM et la puce graphique PlayStation pour afficher des milliers d'images d'animation 2D fluides et des effets de transparence/3D discrète en arrière-plan.",
      visualInnovations:
        "La cape d'Alucard, les images rémanentes lors des déplacements et les salles monumentales mélangent sprites 2D et décors en fausse 3D.",
      audioNotes:
        "Bande-son sur CD audio mêlant clavecin baroque, rock progressif, jazz et électro, devenue une référence absolue.",
    },
    gameDesignEvolution: {
      coreMechanics:
        'Château unique interconnecté, montée en niveaux RPG, centaines d’armes à effets uniques, transformations (loup, chauve-souris, brume) et second château inversé doublant la durée de vie.',
      legacyAndInfluence:
        "Consacre l'architecture dite « Metroidvania » et redéfinit toute la série Castlevania pour la décennie suivante sur GBA et DS.",
      predecessors: ['Castlevania: Rondo of Blood (1993)', 'Super Metroid (1994)'],
      successors: ['Castlevania: Aria of Sorrow (2003)', 'Bloodstained: Ritual of the Night (2019)'],
    },
    commercialFate: {
      outcome: 'culte_tardif',
      verdictLabel: 'Démarrage discret, statut culte mondial',
      explanation:
        "Initialement boudé par Sony America qui privilégiait les jeux 3D, le jeu connaît des ventes modestes au lancement avant que le bouche-à-oreille critique n'en fasse un indispensable de la PlayStation.",
      salesContext: 'Plus de 1,2 million d’exemplaires écoulés sur la durée et de multiples rééditions.',
    },
    arcadeVsConsole: {
      isArcadeOrigin: false,
      comparison:
        "Marque la rupture définitive avec l'héritage arcade rigide des premiers Castlevania : fini le chrono et les vies limitées, place à l'exploration longue.",
    },
    mediaAdaptations: {
      hasAdaptations: true,
      details:
        "Élément central de l'univers adapté dans la série animée Castlevania (Netflix, 2017–2021) où Alucard occupe l'un des rôles principaux.",
    },
    anecdotes: [
      {
        title: 'Le château inversé pour allonger le jeu',
        detail:
          "Craignant que les joueurs expérimentés ne terminent le château trop vite, Koji Igarashi propose de retourner l'ensemble de la carte à l'envers avec de nouveaux ennemis et boss.",
        category: 'Game Design',
      },
      {
        title: 'La réplique culte du doublage anglais',
        detail:
          'Le célèbre échange « What is a man? A miserable little pile of secrets! » est devenu un mème incontournable de l’histoire du jeu vidéo.',
        category: 'Culture',
      },
      {
        title: 'La piste secrète du CD PlayStation',
        detail:
          'Si l’on insérait le disque du jeu dans un lecteur CD audio classique, la piste 1 déclenchait un avertissement vocal humoristique d’Alucard avant de jouer un morceau bonus.',
        category: 'Technique',
      },
    ],
    collectionParallels: [
      {
        targetGameId: 'snes:super-metroid',
        targetGameName: 'Super Metroid',
        axis: 'game_design_evolution',
        axisLabel: 'Évolution du game design',
        connectionSummary:
          'Symphony of the Night reprend la grammaire d’exploration à capacités progressives codifiée par Super Metroid trois ans plus tôt.',
        contrastHighlight: 'Science-fiction silencieuse face à une fresque gothique baroque et RPG.',
      },
      {
        targetGameId: 'snes:super-castlevania-iv',
        targetGameName: 'Super Castlevania IV',
        axis: 'same_studio',
        axisLabel: 'Même studio',
        connectionSummary:
          "Konami passe en six ans d'un hommage technique linéaire sur SNES à une réinvention totale du genre sur PlayStation.",
        contrastHighlight: 'Changement radical de rythme : niveaux séquencés contre château ouvert.',
      },
      {
        targetGameId: 'psx:metal-gear-solid',
        targetGameName: 'Metal Gear Solid',
        axis: 'same_studio',
        axisLabel: 'Même studio',
        connectionSummary:
          "À un an d'écart chez Konami sur PlayStation, les deux titres brisent les codes de leur genre respectif tout en multipliant les clins d'œil audio et quatrième mur.",
        contrastHighlight: '2D artistique à contre-courant contre révolution de la mise en scène 3D.',
      },
    ],
  },
};

export const DEMO_QUIZ: QuizQuestion[] = [
  {
    id: 'q1',
    gameId: 'snes:super-metroid',
    gameName: 'Super Metroid',
    axis: 'game_design_evolution',
    axisLabel: 'Évolution du game design',
    question:
      'Comment Super Metroid enseigne-t-il au joueur le saut mural (Wall Jump) sans afficher le moindre texte de tutoriel ?',
    options: [
      'Via de petites créatures indigènes (Etecoons) qui l’exécutent sous vos yeux',
      'Par un écran de chargement animé entre deux zones',
      'Grâce à un message radio automatique de la Fédération Galactique',
      'Uniquement dans le manuel papier fourni dans la boîte',
    ],
    correctIndex: 0,
    explanation:
      "Yoshio Sakamoto et son équipe ont conçu des salles pièges où les Etecoons et les Dachoras montrent littéralement les mouvements avancés au joueur par l'exemple visuel.",
    difficulty: 'classique',
  },
  {
    id: 'q2',
    gameId: 'pcengine:radeon-earthbound-flop',
    gameName: 'EarthBound (Mother 2)',
    axis: 'commercial_destiny',
    axisLabel: 'Succès & échecs commerciaux',
    question:
      "Quel slogan publicitaire malheureux a contribué à l'échec commercial d'EarthBound en Amérique du Nord en 1995 ?",
    options: [
      '« This game stinks » (Ce jeu pue)',
      '« Too weird for kids » (Trop bizarre pour les enfants)',
      '« Forget 3D, play 1985 »',
      '« Only for RPG masters »',
    ],
    correctIndex: 0,
    explanation:
      "Nintendo of America a lancé une campagne avec des cartes à gratter malodorantes intitulée « This game stinks », rebutant une grande partie du public face à une boîte géante coûteuse.",
    difficulty: 'erudit',
  },
  {
    id: 'q3',
    gameId: 'mame:after-burner-ii',
    gameName: 'After Burner II',
    axis: 'media_adaptation',
    axisLabel: 'Adaptation cinéma & séries',
    question:
      "Dans quel célèbre film de 1991 la borne d'arcade After Burner II apparaît-elle dans une scène culte ?",
    options: [
      'Terminator 2 : Le Jugement dernier',
      'Top Gun',
      'Retour vers le futur II',
      'Jurassic Park',
    ],
    correctIndex: 0,
    explanation:
      'John Connor joue sur une borne arcade After Burner II dans la salle de jeux juste avant de rencontrer le T-1000 et le T-800.',
    difficulty: 'classique',
  },
  {
    id: 'q4',
    gameId: 'snes:chrono-trigger',
    gameName: 'Chrono Trigger',
    axis: 'same_creator',
    axisLabel: 'Même créateur',
    question:
      'Quel trio légendaire surnommé la « Dream Team » s’est réuni en 1995 pour concevoir Chrono Trigger ?',
    options: [
      'Hironobu Sakaguchi, Yuji Horii et Akira Toriyama',
      'Shigeru Miyamoto, Yu Suzuki et Yuzo Koshiro',
      'Hideo Kojima, Shinji Mikami et Nobuo Uematsu',
      'Yuji Naka, Naoto Ohshima et Koji Igarashi',
    ],
    correctIndex: 0,
    explanation:
      'Les créateurs respectifs de Final Fantasy (Sakaguchi), Dragon Quest (Horii) et Dragon Ball (Toriyama) ont uni leurs forces chez Square pour ce monument du JRPG.',
    difficulty: 'classique',
  },
  {
    id: 'q5',
    gameId: 'megadrive:streets-of-rage-2',
    gameName: 'Streets of Rage 2',
    axis: 'graphics_evolution',
    axisLabel: 'Évolution graphique',
    question:
      'Pourquoi la bande-son de Streets of Rage 2 composée par Yuzo Koshiro reste-t-elle un exploit technique sur Mega Drive ?',
    options: [
      'Elle pousse la synthèse FM de la puce YM2612 vers des sonorités club house et techno inédites sur console',
      'Elle utilise un véritable lecteur CD caché dans la cartouche',
      'Elle contient 12 pistes orchestrales enregistrées à Tokyo',
      'Elle supprime tous les bruitages pour libérer de la mémoire',
    ],
    correctIndex: 0,
    explanation:
      'Yuzo Koshiro et Motohiro Kawashima ont programmé leurs propres pilotes audio pour reproduire des basses et percussions inspirées de la scène club de Detroit et Tokyo sur puce FM.',
    difficulty: 'erudit',
  },
  {
    id: 'q6',
    gameId: 'psx:castlevania-sotn',
    gameName: 'Castlevania: Symphony of the Night',
    axis: 'same_era',
    axisLabel: 'Sortie contemporaine',
    question:
      'Quelle décision audacieuse Konami a-t-il prise avec Symphony of the Night en 1997 alors que le marché basculait vers la 3D ?',
    options: [
      'Miser sur une 2D ultra détaillée enrichie de mécaniques RPG et d’un château inversé',
      'Sortir le jeu uniquement sur cartouche d’arcade Neo Geo',
      'Transformer le jeu en shooter à la première personne',
      'Limiter la partie à un chronomètre strict de 30 minutes',
    ],
    correctIndex: 0,
    explanation:
      "Alors que Sony poussait la 3D polygonale, l'équipe a livré l'un des plus somptueux jeux 2D jamais produits, doublant sa carte grâce au fameux château inversé.",
    difficulty: 'classique',
  },
];
