// Todos os números de balanceamento do jogo ficam aqui.
export const MATCH_SECONDS = 300;
export const DAY_SECONDS = 75; // até aqui é dia claro; depois começa a escurecer
export const WORLD_RADIUS = 95;

// scale: tamanho no início da fase (cresce de forma contínua até a próxima)
export const STAGES = [
  { id: 'nascendo', name: 'Nascendo', start: 0, scale: 0.15, speed: 0.85, hp: 40 },
  { id: 'filhote', name: 'Filhote', start: 30, scale: 0.30, speed: 0.95, hp: 55 },
  { id: 'juvenil', name: 'Juvenil', start: 90, scale: 0.50, speed: 1.12, hp: 75 },
  { id: 'semiadulto', name: 'Semiadulto', start: 160, scale: 0.75, speed: 1.08, hp: 105 },
  { id: 'adulto', name: 'Adulto', start: 230, scale: 1.00, speed: 1.10, hp: 150 },
];
export const ADULT_STAGE = 4;
// Fração do dano de dardo que um adulto sente.
export const ADULT_DART = { player: 0.01, prey: 0.5 }; // jogador dinossauro; presas do modo humano
export const GROWTH = { moving: 1, still: 0.5 }; // parado cresce na metade da velocidade
// A cada `every` segundos vivo como adulto, todo o XP da partida é multiplicado por `mult`.
export const ADULT_BONUS = { every: 30, mult: 2, max: Infinity };
// Equivalente do caçador: com `kills` dinossauros derrotados vira Veterano e passa a ganhar o mesmo bônus, até `max` vezes.
export const VETERAN_BONUS = { kills: 8, every: 30, mult: 2, max: 3 };
export const ADULT_PREY_MULT = 2; // dinossauro adulto derrotado vale o dobro
// Chamado do adulto, espelho do apito: mesmos tempos; `size` é quantos vêm ajudar o jogador.
export const PACK = { size: 2, near: 22, far: 36, boost: 1.3, leave: 5 };
export const HIDE_HEIGHT = 2.2; // até esta altura, em metros, cabe nos arbustos

// Medidas reais em metros (o humano tem 1,8). size: altura do adulto; length: comprimento; difficulty: 0 (fácil) a 1 (difícil)
// quad: quadrúpede; herbivore: come frutas em vez de carne; attack: 'mordida', 'chifres' ou 'cauda' (a cauda acerta também quem está atrás)
export const DINOS = [
  { id: 'compsognato', name: 'Compsognato', price: 0, mult: 1, size: 0.6, length: 1, speed: 8.6, hp: 1.0, attack: 'mordida', bite: 35, humans: [1, 3], difficulty: 0.0, homing: false, huntXp: 100, huntHp: 60,
    color: 0x6b6c44, belly: 0xc9c394, stripe: 0x2f4020, blurb: 'Pequeno e ligeiro. Ótimo para começar.' },
  { id: 'velociraptor', name: 'Velociraptor', price: 10000, mult: 1.5, size: 1.12, length: 2, speed: 9.2, hp: 1.1, attack: 'mordida', bite: 45, humans: [2, 4], difficulty: 0.2, homing: false, huntXp: 200, huntHp: 95,
    color: 0x8f6a3e, belly: 0xcdb68c, stripe: 0x33210f, blurb: 'O mais veloz, com garras curvas nos pés.' },
  { id: 'parasauro', name: 'Parasauro', price: 25000, mult: 1.8, size: 4.2, length: 9.5, speed: 9.0, hp: 1.2, quad: true, herbivore: true, attack: 'chifres', bite: 50, humans: [2, 4], difficulty: 0.28, homing: false, huntXp: 250, huntHp: 120,
    color: 0x7d6a45, belly: 0xc7b48a, stripe: 0x3d3a26, blurb: 'Herbívoro veloz, com uma longa crista na cabeça.' },
  { id: 'triceratopes', name: 'Triceratopes', price: 50000, mult: 2, size: 3, length: 8.5, speed: 8.7, hp: 1.35, quad: true, herbivore: true, attack: 'chifres', bite: 60, humans: [2, 5], difficulty: 0.34, homing: false, huntXp: 300, huntHp: 150,
    color: 0x75664f, belly: 0xb5a37f, stripe: 0x41372b, blurb: 'Três chifres e um escudo de osso. Ataca de cabeça.' },
  { id: 'estegossauro', name: 'Estegossauro', price: 75000, mult: 2.2, size: 4, length: 7.5, speed: 8.6, hp: 1.35, quad: true, herbivore: true, attack: 'cauda', bite: 60, humans: [2, 5], difficulty: 0.4, homing: false, huntXp: 350, huntHp: 160,
    color: 0x5f5c3e, belly: 0xb0a878, stripe: 0x33371f, blurb: 'Placas nas costas e espinhos na cauda, que acerta por todos os lados.' },
  { id: 'carnotauro', name: 'Carnotauro', price: 100000, mult: 2.5, size: 4.2, length: 8, speed: 9.0, hp: 1.35, attack: 'mordida', bite: 60, humans: [2, 5], difficulty: 0.45, homing: false, huntXp: 400, huntHp: 170,
    color: 0x70443a, belly: 0xc09a78, stripe: 0x331813, blurb: 'Chifres na testa e arrancada forte.' },
  { id: 'barionix', name: 'Barionix', price: 150000, mult: 3, size: 4, length: 8.8, speed: 8.8, hp: 1.45, attack: 'mordida', bite: 70, humans: [2, 5], difficulty: 0.53, homing: false, huntXp: 500, huntHp: 200,
    color: 0x6d736f, belly: 0x9a9a90, stripe: 0x2a3030, blurb: 'Focinho de crocodilo e garras enormes. Pescador cinzento.' },
  { id: 'alossauro', name: 'Alossauro', price: 200000, mult: 3.4, size: 4.6, length: 10, speed: 9.0, hp: 1.6, attack: 'mordida', bite: 80, humans: [2, 6], difficulty: 0.61, homing: false, huntXp: 600, huntHp: 240,
    color: 0x2c2b27, belly: 0x7d6a4d, stripe: 0x08090b, blurb: 'Caçador escuro, com chifres sobre os olhos e espinhos nas costas.' },
  { id: 'trex', name: 'T-Rex', price: 250000, mult: 4, size: 6.2, length: 12, speed: 8.7, hp: 1.8, attack: 'mordida', bite: 100, humans: [1, 6], difficulty: 0.7, homing: true, huntXp: 800, huntHp: 290,
    color: 0x65543b, belly: 0xa8946d, stripe: 0x2a2116, blurb: 'O rei. Derruba um humano com uma mordida.' },
  { id: 'espinossauro', name: 'Espinossauro', price: 400000, mult: 5, size: 6, length: 14.5, speed: 8.5, hp: 2.05, attack: 'mordida', bite: 110, humans: [1, 6], difficulty: 0.78, homing: true, huntXp: 1200, huntHp: 370,
    color: 0x2f3024, belly: 0x7b6c52, stripe: 0x8f5212, blurb: 'Vela gigante listrada de laranja e cauda de remo.' },
  { id: 'giganotossauro', name: 'Giganotossauro', price: 500000, mult: 6, size: 6.4, length: 13, speed: 8.7, hp: 2.3, attack: 'mordida', bite: 120, humans: [1, 7], difficulty: 0.85, homing: true, huntXp: 1600, huntHp: 460,
    color: 0x55625f, belly: 0x9ca59a, stripe: 0x1b2628, blurb: 'O maior dos carnívoros. Só para mestres.' },
  { id: 'brontossauro', name: 'Brontossauro', price: 1000000, mult: 8, size: 8, length: 22, speed: 9, hp: 9, quad: true, herbivore: true, attack: 'cauda', bite: 140, humans: [1, 7], difficulty: 0.95, homing: true, huntXp: 2400, huntHp: 650,
    color: 0x6b6a61, belly: 0xa39d8b, stripe: 0x3c3c38, blurb: 'Um gigante de 22 metros. Varre os caçadores com a cauda.' },
];

// Terreno. slow: velocidade que resta no meio da lama; sink: quanto afunda (fração da altura, até `deepest` metros).
// Ninguém fica preso: a lama nunca reduz abaixo de `slow`. Subir ladeira cansa; descer ajuda um pouco.
export const MUD = { slow: 0.4, sink: 0.16, deepest: 0.55 };
export const SLOPE = { up: 0.5, down: 0.18, min: 0.5 };

// Terremoto: `chance` de acontecer em cada partida; `start` é a faixa de segundos em que pode começar.
// Só acontece de dia: início + duração precisam caber em DAY_SECONDS.
// A fenda (meia largura, profundidade e comprimento em metros) sempre tem paredes que dá para subir.
export const QUAKE = { chance: 0.1, seconds: 10, start: [15, 45], width: 3.4, depth: 3.4, length: 72, nodes: 11 };

export const HOMING_SECONDS = 3;
export const WEAPONS = [
  { id: 'basico', name: 'Dardo básico', price: 0, damage: 10, cooldown: 0.9, speed: 34, homing: false, color: 0xffd166, blurb: 'Simples e confiável.' },
  { id: 'reforcado', name: 'Dardo reforçado', price: 50000, damage: 20, cooldown: 0.9, speed: 36, homing: false, color: 0xff9f43, blurb: 'Dose dupla de tranquilizante.' },
  { id: 'rapido', name: 'Dardo rápido', price: 100000, damage: 18, cooldown: 0.45, speed: 42, homing: false, color: 0x4cc9f0, blurb: 'Recarrega na metade do tempo.' },
  { id: 'perseguidor', name: 'Dardo perseguidor', price: 500000, damage: 25, cooldown: 0.8, speed: 22, homing: true, color: 0xc77dff, blurb: 'Persegue o dinossauro por 3 segundos.' },
  { id: 'supremo', name: 'Dardo supremo', price: 1000000, damage: 45, cooldown: 0.5, speed: 25, homing: true, color: 0xff4d6d, blurb: 'Persegue por 3 segundos e derruba gigantes.' },
];

export const XP = { perSecond: 0.2, perHuman: 500, survive: 20, botKillShare: 0.25 };

export const HUMAN = { hp: 100, speed: 8.2, height: 1.8, respawn: 13 };
export const ALLY = { start: 1, killsPerBot: 2, max: 5, damage: 6, cooldown: 2.0 };
export const PREY = { start: 4, max: 7, killsPerExtra: 5, killsPerTier: 2, respawn: 6 };
// Apito: ver o dinossauro sem parar por `seconds` permite chamar o grupo por `duration`.
// `grace` tolera um tronco passando na frente; `boost` acelera quem foi chamado.
export const WHISTLE = { seconds: 5, duration: 10, grace: 0.5, range: 48, boost: 1.2 };
// Comida (carne ou frutas, conforme a espécie): rara, fora do radar. `growth` é a fração da barra de evolução.
export const MEAT = { growth: 0.05, first: [15, 30], every: [35, 60], max: 2, lasts: 80, near: 16, far: 60 };
export const FRUITS = [
  { id: 'maca', name: 'Maçãs', color: 0xb3161c },
  { id: 'banana', name: 'Bananas', color: 0xe3b51f },
  { id: 'manga', name: 'Mangas', color: 0xe08a1e },
];
// O fôlego não volta aos poucos: recarrega inteiro `refillSeconds` depois do primeiro uso.
export const STAMINA = { max: 100, sprintCost: 20, dodgeCost: 28, refillSeconds: 120, sprintMult: 1.45 };
