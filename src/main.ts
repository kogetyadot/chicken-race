import './styles.css';
import { Game } from './game/Game';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root') as HTMLElement | null;

  if (!canvas || !uiRoot) {
    throw new Error('Missing #game-canvas or #ui-root container elements');
  }

  const game = new Game(canvas, uiRoot);
  await game.init();
}

void bootstrap();
