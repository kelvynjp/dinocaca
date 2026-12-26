# DinoCaça

Jogo 3D para navegador, desenvolvido por Kelvyn e Enzo.

## Jogar
Precisa do [Node.js](https://nodejs.org). Não há nada para instalar.

    npm start

Abra `http://localhost:8080`. Para jogar no celular, use o endereço de Wi-Fi mostrado no terminal (mesma rede).

| | Computador | Celular |
|---|---|---|
| Andar | WASD ou setas | Arrastar no lado esquerdo |
| Câmera | Mouse | Arrastar no lado direito |
| Correr / esquivar | Shift / Espaço | Botões |
| Atacar ou atirar | Clique | Botão |
| Apitar (humano) ou chamar o bando (adulto) | F | Botão Apito / Chamar |
| Pausar | Esc | Botão II |

## Regras especiais
- **Apito**: ver um dinossauro por 5s sem parar permite chamar todo o grupo por 10s. Vale para os caçadores do computador e para o jogador humano.
- **Minimapa**: só aparece durante os 10s do apito.
- **Adulto (jogando de dinossauro)**: dardos fazem só 1% do dano. A cada 30s vivo, o XP da partida dobra. Nas presas do modo humano, o dardo faz 50% do dano.
- **Derrota (nos dois modos)**: perde todo o XP da partida; o saldo guardado não muda.
- **Veterano (jogando de humano)**: com 8 dinossauros derrotados pelo grupo, o XP da partida dobra a cada 30s, até 3 vezes. Adultos valem o dobro.
- **Dinossauros**: na ordem da loja, Compsognato, Velociraptor, Parasauro, Triceratopes, Estegossauro, Carnotauro, Barionix, Alossauro, T-Rex, Espinossauro, Giganotossauro e Brontossauro, todos em proporção real. Herbívoros atacam com chifres ou cauda; a cauda acerta também quem está atrás.
- **Lama**: dinossauros e humanos andam a cerca de 40% da velocidade e afundam um pouco, mas ninguém fica preso.
- **Morros e encostas**: subir é mais lento, descer é um pouco mais rápido. Um morro tapa a visão e protege dos dardos.
- **Terremoto**: evento raro: acontece em cerca de 1 a cada 10 partidas, em momento sorteado e sempre de dia, e dura 10s. A terra treme e abre uma fenda que fica até o fim. Quem cai sai andando, mais devagar; lá dentro, os caçadores têm dificuldade de ver você.
- **Tempestade**: a chuva molha a tela, a pele e o chão, e o som engrossa junto com ela. Há relâmpagos nas nuvens e raios, com o trovão chegando depois do clarão.
- **Crescimento**: parado, o dinossauro cresce na metade da velocidade.
- **Chamado do bando**: o adulto que vê um caçador por 5s pode chamar outros adultos por 10s. Vale também para os dinossauros do computador.
- **Caçador derrotado**: 500 XP vezes o multiplicador da espécie (500 com o Compsognato, 4.000 com o Brontossauro).
- **Noite**: escurece até ficar quase tudo preto; restam as lanternas dos humanos e os raios.
- **Tamanho real**: os dinossauros têm medidas reais em relação ao humano de 1,8 m.
- **Fôlego**: não volta aos poucos; recarrega inteiro 2 minutos depois do primeiro uso.
- **Comida**: carne para os carnívoros; maçãs, bananas ou mangas para os herbívoros. Aparece raramente, não está no radar e avança 5% da barra de evolução.

## Instalar no celular
Abra https://kelvynjp.github.io/dinocaca/ no celular.
- **Android (Chrome)**: menu ⋮ > Instalar app (ou Adicionar à tela inicial).
- **iPhone (Safari)**: Compartilhar > Adicionar à Tela de Início.

Depois da primeira abertura completa, funciona sem internet. Para publicar mudanças, rode `npm run publicar`; o celular baixa a versão nova ao abrir o jogo e passa a usá-la na abertura seguinte.

## Ajustar o jogo
Preços, tempos, dificuldade, armas e o terremoto (`QUAKE`), a força da lama (`MUD`) e das ladeiras (`SLOPE`) ficam em `js/config.js`. A posição dos morros e das poças fica em `js/terrain.js`.
Rode `npm test` depois de mudar as regras.
Para testar, `?speed=10` acelera a partida, `?quake` força um terremoto logo no início e `?debug` expõe `window.__game`.

O progresso fica salvo no navegador. Three.js r188 (licença MIT) está em `vendor/`, compactado a partir dos arquivos oficiais com `npx terser@5 arquivo.js --module -c -m --comments '/@license/'`.

## Modelos dos dinossauros

Ficam prontos em `js/dinos/*.bin`. A anatomia está em `tools/anatomy.mjs`; depois de mudar algo lá, rode `node tools/build-dinos.mjs [espécie]`.

As esculturas são próprias, feitas por código. Serviram de referência visual estes modelos do Sketchfab (CC BY 4.0; nenhum arquivo deles é usado): Parasaurolophus JW, Echo The Velociraptor, JW Stegosaurus e Triceratops JW (tiranossaurocaua), trex Jw (kenchoo), Carnotaurus Disney (lazaronogueira832), Leucistic Baryonyx (joeandrollamoso), Allosaurus BABR (jimmyho905) e Striper the Spinosaurus (sharksly).
