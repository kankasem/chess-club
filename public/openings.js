// side: who the bot plays. lines[0] is the main line; `show` is how many plies of it the preview plays.
// The bot matches by position, so transpositions stay in book.
import { Chess } from './vendor/chess.js';

export const OPENINGS = [
  // ---- bot has White
  { id: 'ruy', side: 'w', name: 'Ruy Lopez', show: 5, about: 'Pressure on the knight that guards e5. Needs you to answer 1.e4 with e5.', lines: [
    'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3',
    'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4 d4 b5 Bb3 d5 dxe5 Be6',
    'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8 Nc3',
    'e4 e5 Nf3 Nc6 Bb5 d6 d4 Bd7 Nc3 Nf6 O-O', 'e4 e5 Nf3 Nc6 Bb5 f5 Nc3 fxe4 Nxe4', 'e4 e5 Nf3 Nc6 Bb5 Bc5 c3 Nf6 d4',
    'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4', 'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3'] },
  { id: 'italian', side: 'w', name: 'Italian Game', show: 5, about: 'Quick development, eyes on f7. Needs 1...e5.', lines: [
    'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 a4',
    'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 a4', 'e4 e5 Nf3 Nc6 Bc4 Be7 d4 d6 h3', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4', 'e4 e5 Nf3 d6 Bc4 Be7 d4'] },
  { id: 'evans', side: 'w', name: 'Evans Gambit', show: 7, about: 'Gives up the b-pawn for a fast attack. Needs 1...e5 and an early ...Bc5.', lines: [
    'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O Nge7 cxd4 d5 exd5 Nxd5',
    'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Be7 d4 Na5 Nxe5', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Bc5 d4 exd4 O-O', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bb6 a4 a6 Nc3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O'] },
  { id: 'scotch', side: 'w', name: 'Scotch Game', show: 5, about: 'Opens the centre on move three. Needs 1...e5.', lines: [
    'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4',
    'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Qh4 Nc3 Bb4 Be2', 'e4 e5 Nf3 Nf6 d4 Nxe4 Bd3 d5 Nxe5', 'e4 e5 Nf3 d6 d4 exd4 Nxd4'] },
  { id: 'vienna', side: 'w', name: 'Vienna Gambit', show: 5, about: 'A knight first, then f4. Needs 1...e5.', lines: [
    'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3',
    'e4 e5 Nc3 Nf6 f4 exf4 e5 Qe7 Qe2 Ng8 Nf3', 'e4 e5 Nc3 Nc6 f4 exf4 Nf3 g5 h4', 'e4 e5 Nc3 Bc5 Nf3 d6 d4'] },
  { id: 'kings-gambit', side: 'w', name: "King's Gambit", show: 3, about: 'Old-school attack from move two. Needs 1...e5.', lines: [
    'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6 Bc4 d5 exd5 Bd6 d4',
    'e4 e5 f4 exf4 Nf3 d6 d4 g5 h4 g4 Ng1', 'e4 e5 f4 exf4 Nf3 d5 exd5 Nf6 Bc4', 'e4 e5 f4 d5 exd5 exf4 Nf3', 'e4 e5 f4 Bc5 Nf3 d6 c3', 'e4 e5 f4 exf4 Nf3 Nf6 e5 Nh5 d4'] },
  { id: 'open-sicilian', side: 'w', name: 'Open Sicilian', show: 5, about: 'White’s sharpest reply to the Sicilian. Needs 1...c5.', lines: [
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3',
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 O-O-O', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4',
    'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3 Nf6 O-O', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Qd2'] },
  { id: 'qg', side: 'w', name: "Queen's Gambit", show: 3, about: 'Offers the c-pawn to win the centre. Needs 1...d5.', lines: [
    'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6',
    'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3',
    'd4 d5 c4 e5 dxe5 d4 Nf3 Nc6 g3', 'd4 d5 c4 Nf6 cxd5 Nxd5 e4 Nf6 Nc3', 'd4 Nf6 c4 e6 Nc3 d5 Bg5 Be7 e3', 'd4 e6 c4 d5 Nc3 Nf6 Bg5'] },
  { id: 'london', side: 'w', name: 'London System', show: 5, about: 'The same solid setup against almost anything.', lines: [
    'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3 O-O Bd3',
    'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3 c5 c3', 'd4 Nf6 Bf4 e6 e3 c5 c3 d5 Nd2 Nc6 Ngf3 Bd6 Bg3', 'd4 d5 Bf4 c5 e3 Nc6 c3 Qb6 Qb3', 'd4 e6 Bf4 d5 e3 Nf6 Nf3', 'd4 g6 Bf4 Bg7 e3 d6 Nf3', 'd4 f5 Bf4 Nf6 e3 e6 Nf3', 'd4 c6 Bf4 d5 e3', 'd4 d6 Bf4 Nf6 Nf3'] },
  { id: 'catalan', side: 'w', name: 'Catalan', show: 7, about: 'A long-range bishop on g2. Needs ...e6 and ...d5.', lines: [
    'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 Qxc4 b5 Qc2',
    'd4 Nf6 c4 e6 g3 Bb4+ Bd2 Be7 Bg2 d5 Nf3', 'd4 d5 c4 e6 g3 Nf6 Bg2 dxc4 Nf3', 'd4 e6 c4 d5 g3 Nf6 Bg2', 'd4 Nf6 c4 g6 g3 Bg7 Bg2 O-O Nc3'] },
  { id: 'english', side: 'w', name: 'English Opening', show: 1, about: 'Takes the centre from the side with 1.c4.', lines: [
    'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7 d3',
    'c4 c5 Nf3 Nf6 Nc3 Nc6 g3 d5 cxd5 Nxd5 Bg2', 'c4 Nf6 Nc3 e6 e4 d5 e5 d4 exf6 dxc3 bxc3 Qxf6 d4', 'c4 e6 Nf3 d5 g3 Nf6 Bg2 Be7 O-O', 'c4 g6 Nc3 Bg7 g3 e5 Bg2', 'c4 c6 e4 d5 exd5 cxd5 d4'] },
  { id: 'reti', side: 'w', name: 'Réti Opening', show: 3, about: 'Knight out first, then chip at d5.', lines: [
    'Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O O-O b3 c5 Bb2',
    'Nf3 d5 c4 d4 g3 Nc6 Bg2 e5 d3', 'Nf3 d5 c4 c6 b3 Nf6 Bb2 Bf5 g3', 'Nf3 d5 c4 dxc4 e3 Nf6 Bxc4 e6', 'Nf3 Nf6 c4 g6 g3 Bg7 Bg2 O-O O-O', 'Nf3 c5 c4 Nc6 Nc3'] },
  // ---- bot has Black
  { id: 'najdorf', side: 'b', name: 'Sicilian Najdorf', show: 10, about: 'Sharp and ambitious. Open with 1.e4 to get it.', lines: [
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O',
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bc4 e6 Bb3 b5',
    'e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7 O-O Nc6', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6', 'e4 c5 Bc4 e6 Nf3 Nc6', 'e4 c5 f4 d5 exd5 Nf6', 'e4 c5 Nf3 d6 c3 Nf6', 'e4 c5 Nf3 d6 Bc4 Nf6 d3 Nc6', 'e4 c5 d3 Nc6', 'e4 c5 Qh5 Nf6'] },
  { id: 'dragon', side: 'b', name: 'Sicilian Dragon', show: 10, about: 'Bishop to g7 and a race to checkmate. Open with 1.e4.', lines: [
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4 Bd7 O-O-O Rc8',
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be2 Bg7 O-O O-O Be3 Nc6', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Bc4 Bg7 O-O O-O', 'e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7', 'e4 c5 Nc3 Nc6 Nf3 g6', 'e4 c5 c3 Nf6 e5 Nd5', 'e4 c5 d4 cxd4 c3 dxc3', 'e4 c5 Bc4 e6', 'e4 c5 f4 g6 Nf3 Bg7', 'e4 c5 Nf3 d6 Bc4 Nf6 d3 g6'] },
  { id: 'e5', side: 'b', name: 'Open Game (1...e5)', show: 4, about: 'Classical and direct. Open with 1.e4.', lines: [
    'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5',
    'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O', 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Nd4', 'e4 e5 Nc3 Nf6 f4 d5', 'e4 e5 f4 exf4 Nf3 d6', 'e4 e5 Bc4 Nf6 d3 c6', 'e4 e5 Qh5 Nc6 Bc4 g6', 'e4 e5 d4 exd4 Qxd4 Nc6'] },
  { id: 'petrov', side: 'b', name: 'Petrov Defence', show: 4, about: 'Mirrors your knight and stays rock solid. Open with 1.e4 and 2.Nf3.', lines: [
    'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7',
    'e4 e5 Nf3 Nf6 d4 Nxe4 Bd3 d5 Nxe5 Nd7', 'e4 e5 Nf3 Nf6 Nc3 Nc6 Bb5 Bb4', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 Nc3 Nxc3 dxc3 Be7', 'e4 e5 Nf3 Nf6 Bc4 Nxe4', 'e4 e5 Nc3 Nf6 f4 d5', 'e4 e5 Bc4 Nf6'] },
  { id: 'french', side: 'b', name: 'French Defence', show: 4, about: 'Lets you have the centre, then attacks it. Open with 1.e4.', lines: [
    'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 Qc7',
    'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Nh6', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6 Ne2 cxd4 cxd4 f6', 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O', 'e4 e6 d3 d5 Nd2 Nf6 Ngf3 c5', 'e4 e6 Nf3 d5 e5 c5', 'e4 e6 Nf3 d5 exd5 exd5', 'e4 e6 Nc3 d5', 'e4 e6 Bc4 d5', 'd4 e6 e4 d5'] },
  { id: 'caro', side: 'b', name: 'Caro-Kann', show: 4, about: 'Solid pawns, no bad bishop. Open with 1.e4.', lines: [
    'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6',
    'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 Nd7', 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Bb4', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6', 'e4 c6 d4 d5 Nd2 dxe4 Nxe4 Bf5', 'e4 c6 Nf3 d5 Nc3 Bg4', 'e4 c6 Nc3 d5', 'e4 c6 Bc4 d5', 'e4 c6 c4 d5', 'e4 c6 d3 d5'] },
  { id: 'scandi', side: 'b', name: 'Scandinavian', show: 2, about: 'Challenges your pawn on move one. Open with 1.e4.', lines: [
    'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6',
    'e4 d5 exd5 Qxd5 d4 Nc6 Nf3 Bg4', 'e4 d5 exd5 Qxd5 Nf3 Bg4 Be2 Nc6', 'e4 d5 e5 c5 Nf3 Nc6', 'e4 d5 Nc3 dxe4 Nxe4 Nf6', 'e4 d5 d4 dxe4'] },
  { id: 'pirc', side: 'b', name: 'Pirc Defence', show: 6, about: 'Invites a big centre and counterpunches. Open with 1.e4.', lines: [
    'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O Bd3 Na6',
    'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O c6', 'e4 d6 d4 Nf6 Nc3 g6 Be3 c6 Qd2 b5', 'e4 d6 Nf3 Nf6 Nc3 g6 d4 Bg7', 'e4 d6 d4 Nf6 Bd3 e5', 'e4 d6 d4 Nf6 f3 e5', 'e4 d6 Bc4 Nf6 d3 g6'] },
  { id: 'kid', side: 'b', name: "King's Indian", show: 10, about: 'Castles fast, then storms your king. Open with 1.d4 or 1.c4.', lines: [
    'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1 Nd7',
    'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 e5', 'd4 Nf6 c4 g6 g3 Bg7 Bg2 O-O Nf3 d6 O-O Nbd7', 'd4 Nf6 Nf3 g6 g3 Bg7 Bg2 O-O', 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O', 'd4 Nf6 Nf3 g6 c4 Bg7 Nc3 O-O e4 d6', 'c4 Nf6 Nc3 g6 e4 d6 d4 Bg7', 'Nf3 Nf6 g3 g6 Bg2 Bg7 O-O O-O', 'd4 Nf6 Nc3 g6 e4 d6', 'd4 Nf6 Bg5 Ne4 Bf4 d5'] },
  { id: 'nimzo', side: 'b', name: 'Nimzo-Indian', show: 6, about: 'Pins the c3 knight and fights for e4. Open with 1.d4, 2.c4, 3.Nc3.', lines: [
    'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7',
    'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 d5', 'd4 Nf6 c4 e6 Nc3 Bb4 Nf3 b6 Bg5 Bb7', 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4+ Bd2 Be7', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7', 'd4 Nf6 Nf3 e6 c4 b6', 'd4 Nf6 Bf4 e6 e3 c5', 'd4 Nf6 Bg5 e6 e4 h6', 'c4 Nf6 Nc3 e6 d4 Bb4'] },
  { id: 'qgd', side: 'b', name: "Queen's Gambit Declined", show: 4, about: 'Holds d5 and refuses to budge. Open with 1.d4.', lines: [
    'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5',
    'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6 e3 Be7 Bd3 O-O', 'd4 d5 c4 e6 Nf3 Nf6 Nc3 Be7 Bf4 O-O e3 c5', 'd4 d5 c4 e6 Nf3 Nf6 g3 Be7 Bg2 O-O', 'd4 d5 Nf3 Nf6 c4 e6', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6', 'd4 d5 Nc3 Nf6 Bf4 e6', 'c4 e6 Nc3 d5 d4 Nf6', 'Nf3 d5 d4 Nf6 c4 e6', 'd4 d5 e3 Nf6'] },
  { id: 'slav', side: 'b', name: 'Slav Defence', show: 4, about: 'Props up d5 with the c-pawn. Open with 1.d4.', lines: [
    'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O O-O',
    'd4 d5 c4 c6 Nc3 Nf6 e3 e6 Nf3 Nbd7 Bd3 dxc4 Bxc4 b5', 'd4 d5 c4 c6 cxd5 cxd5 Nc3 Nf6 Bf4 Nc6 e3 Bf5', 'd4 d5 Nf3 Nf6 c4 c6', 'd4 d5 Bf4 Nf6 e3 c6', 'c4 c6 d4 d5', 'Nf3 d5 c4 c6', 'd4 d5 Nc3 Nf6 Bf4 c6'] },
  { id: 'dutch', side: 'b', name: 'Dutch Defence', show: 2, about: 'Grabs e4 and plays for your king. Open with 1.d4.', lines: [
    'd4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6 Nc3 Qe8',
    'd4 f5 c4 Nf6 Nc3 g6 Nf3 Bg7', 'd4 f5 c4 Nf6 g3 g6 Bg2 Bg7', 'd4 f5 Nc3 d5 Bg5 g6', 'd4 f5 Bg5 g6 Nc3 Bg7', 'd4 f5 e4 fxe4 Nc3 Nf6 Bg5 Nc6', 'd4 f5 Nf3 Nf6 g3 g6', 'c4 f5 Nc3 Nf6', 'Nf3 f5 g3 Nf6'] },
  { id: 'benoni', side: 'b', name: 'Modern Benoni', show: 6, about: 'Unbalanced pawns and open lines. Open with 1.d4 and 2.c4.', lines: [
    'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7 Be2 O-O O-O Re8',
    'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 Nf3 g6 g3 Bg7 Bg2 O-O', 'd4 Nf6 c4 c5 Nf3 cxd4 Nxd4 e6', 'd4 Nf6 c4 c5 e3 g6', 'd4 Nf6 Nf3 c5 d5 e6 c4 exd5 cxd5 d6', 'd4 Nf6 Bf4 c5 e3 Qb6'] },
];

export const openingById = (id) => OPENINGS.find((o) => o.id === id);
const posKey = (c) => c.fen().split(' ').slice(0, 4).join(' ');
const books = new Map();

/** Map of position -> moves (SAN) this opening plays there, main line first. */
export function bookFor(id) {
  if (books.has(id)) return books.get(id);
  const map = new Map();
  for (const line of openingById(id).lines) {
    const c = new Chess();
    for (const san of line.split(' ')) {
      const k = posKey(c), list = map.get(k) || map.set(k, []).get(k);
      const m = c.move(san).san;
      if (!list.includes(m)) list.push(m);
    }
  }
  books.set(id, map);
  return map;
}
export const bookMoves = (id, chess) => bookFor(id).get(posKey(chess)) || [];

export function previewMoves(id) {
  const o = openingById(id);
  return o.lines[0].split(' ').slice(0, o.show);
}
