// Редактор игроков (этап 5)
export class Editor {
  constructor(app, scene) { this.app = app; this.scene = scene; this.active = false; }
  setActive(a) { this.active = a; }
  back() { return false; }
  update() {}
}
