import { ensureInitialSeed, resetAppointmentsAndChats } from '../../database/seed.ts';

export class DemoService {
  static initializeDatabase(): void {
    ensureInitialSeed();
  }

  static resetDemoData(): void {
    resetAppointmentsAndChats();
  }
}
