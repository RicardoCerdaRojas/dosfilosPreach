import ExpoModulesCore
import UIKit

/**
 * Lo que el atril necesita de iOS y React Native no entrega:
 *
 * - las teclas de un pedal, un pasador o un teclado (vista `AtrilTeclasView`);
 * - el doble toque del Apple Pencil (la misma vista);
 * - el bloqueo de orientación mientras se predica (`bloquearOrientacion`).
 */
public final class AtrilNativoModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AtrilNativo")

    /// Si este iPad tiene cómo pedir la pantalla fija (iPadOS 26 o posterior).
    /// Sin esto, la opción no se ofrece: prometería algo que no pasa.
    Constant("puedeBloquearOrientacion") { () -> Bool in
      return BloqueoDeOrientacion.disponible
    }

    // Una recarga de JS (en desarrollo) no desmonta el atril: sin esto, la app
    // entera quedaba con la pantalla fija.
    OnCreate {
      DispatchQueue.main.async { _ = BloqueoDeOrientacion.pedir(false) }
    }
    OnDestroy {
      DispatchQueue.main.async { _ = BloqueoDeOrientacion.pedir(false) }
    }

    /// Pide a iPadOS que no gire la pantalla (o que vuelva a girar).
    /// Devuelve `false` si el sistema no tiene cómo pedirlo (antes de iPadOS 26).
    /// Apple no garantiza que el pedido se respete: hay que mirarlo en el aparato.
    AsyncFunction("bloquearOrientacion") { (bloquear: Bool) -> Bool in
      return BloqueoDeOrientacion.pedir(bloquear)
    }.runOnQueue(.main)

    View(AtrilTeclasView.self) {
      Events("onTecla", "onDobleToqueLapiz")

      Prop("teclas") { (view, on: Bool?) in
        view.teclasActivas = on ?? false
      }

      Prop("lapiz") { (view, on: Bool?) in
        view.lapizActivo = on ?? false
      }
    }
  }
}

/**
 * `prefersInterfaceOrientationLocked` (iPadOS 26) es una propiedad que cada
 * controlador sobrescribe en su subclase. Los controladores de React Native no
 * son nuestros: se cambia la implementación de la clase base una sola vez para
 * que lea una bandera. Fuera del atril la bandera es `false`, que es lo que
 * devuelve UIKit por omisión.
 *
 * Se usa el nombre del selector y no la API tipada para compilar igual con un
 * SDK anterior a iOS 26 y, en un sistema anterior, no hacer nada.
 */
enum BloqueoDeOrientacion {
  static var bloqueada = false
  private static var instalado = false
  private static let preferencia = NSSelectorFromString("prefersInterfaceOrientationLocked")
  private static let avisar = NSSelectorFromString("setNeedsUpdateOfPrefersInterfaceOrientationLocked")

  static var disponible: Bool {
    return UIViewController.instancesRespond(to: preferencia) && UIViewController.instancesRespond(to: avisar)
  }

  static func pedir(_ bloquear: Bool) -> Bool {
    guard disponible else { return false }
    // Desbloquear sin haber bloqueado nunca: no hay nada que tocar.
    if !bloquear && !instalado { return true }
    if !instalado {
      guard let original = class_getInstanceMethod(UIViewController.self, preferencia),
            let propia = class_getInstanceMethod(
              UIViewController.self, #selector(UIViewController.atril_prefiereOrientacionBloqueada))
      else { return false }
      method_exchangeImplementations(original, propia)
      instalado = true
    }
    bloqueada = bloquear
    for escena in UIApplication.shared.connectedScenes {
      guard let ventanas = (escena as? UIWindowScene)?.windows else { continue }
      for ventana in ventanas {
        if let raiz = ventana.rootViewController { avisarATodos(raiz) }
      }
    }
    return true
  }

  /// No se sabe qué controlador consulta el sistema: se avisa a todos los visibles.
  private static func avisarATodos(_ controlador: UIViewController) {
    _ = controlador.perform(avisar)
    for hijo in controlador.children { avisarATodos(hijo) }
    if let presentado = controlador.presentedViewController, presentado.presentingViewController === controlador {
      avisarATodos(presentado)
    }
  }
}

extension UIViewController {
  @objc func atril_prefiereOrientacionBloqueada() -> Bool {
    return BloqueoDeOrientacion.bloqueada
  }
}

/**
 * Vista invisible del atril. Con `teclas`, toma el foco del teclado y manda a
 * JS cada tecla apretada (una vez por pulsación: mantenerla no repite). Con
 * `lapiz`, escucha el doble toque del Apple Pencil y manda la acción que el
 * pastor eligió en Ajustes del iPad.
 */
public final class AtrilTeclasView: ExpoView, UIPencilInteractionDelegate {
  let onTecla = EventDispatcher()
  let onDobleToqueLapiz = EventDispatcher()

  private lazy var interaccionLapiz: UIPencilInteraction = {
    let interaccion = UIPencilInteraction()
    interaccion.delegate = self
    return interaccion
  }()

  var teclasActivas = false {
    didSet {
      actualizarFoco()
      vigilarFoco()
    }
  }

  /**
   * El foco del teclado se puede perder sin aviso (un aviso del sistema, el
   * cierre animado de una capa que se lo devuelve a otro). Si el pedal muere
   * en medio del sermón nadie se entera: mientras el atril escucha, cada
   * segundo se revisa y se recupera. JS apaga `teclas` mientras hay una capa
   * abierta, así que no se le quita el foco a un campo de texto.
   */
  private var vigilante: Timer?

  private func vigilarFoco() {
    let hace = teclasActivas && window != nil
    if hace && vigilante == nil {
      vigilante = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
        self?.actualizarFoco()
      }
    } else if !hace {
      vigilante?.invalidate()
      vigilante = nil
    }
  }

  var lapizActivo = false {
    didSet {
      if lapizActivo && interaccionLapiz.view == nil { addInteraction(interaccionLapiz) }
      interaccionLapiz.isEnabled = lapizActivo
    }
  }

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    NotificationCenter.default.addObserver(
      self, selector: #selector(recuperarFoco),
      name: UIApplication.didBecomeActiveNotification, object: nil)
    NotificationCenter.default.addObserver(
      self, selector: #selector(recuperarFoco),
      name: UIWindow.didBecomeKeyNotification, object: nil)
  }

  deinit {
    vigilante?.invalidate()
    NotificationCenter.default.removeObserver(self)
  }

  public override var canBecomeFirstResponder: Bool { teclasActivas }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    actualizarFoco()
    vigilarFoco()
  }

  @objc private func recuperarFoco() {
    actualizarFoco()
  }

  private func actualizarFoco() {
    guard window != nil else { return }
    if teclasActivas {
      if !isFirstResponder { becomeFirstResponder() }
    } else if isFirstResponder {
      resignFirstResponder()
    }
  }

  /// Las teclas que pasan página (códigos HID; el mapa fino está en JS,
  /// `atrilTeclas.ts`). Tab, Esc, Intro, letras y los atajos con Cmd, Ctrl u
  /// Opción siguen su camino: el acceso con teclado y el sistema los necesitan.
  private static let dePagina: Set<UIKeyboardHIDUsage> = [
    .keyboardSpacebar, .keyboardPageUp, .keyboardPageDown,
    .keyboardRightArrow, .keyboardLeftArrow, .keyboardDownArrow, .keyboardUpArrow,
  ]

  /// Hay algo presentado encima del atril (una capa de React Native, un aviso
  /// del sistema): la tecla no es para la página que quedó debajo.
  private var tapada: Bool {
    var r: UIResponder? = self
    while let actual = r {
      if let controlador = actual as? UIViewController { return controlador.presentedViewController != nil }
      r = actual.next
    }
    return false
  }

  private func esNuestra(_ press: UIPress) -> Bool {
    guard teclasActivas, !tapada, let tecla = press.key else { return false }
    if !tecla.modifierFlags.intersection([.command, .control, .alternate]).isEmpty { return false }
    return AtrilTeclasView.dePagina.contains(tecla.keyCode)
  }

  public override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    for press in presses where esNuestra(press) {
      guard let tecla = press.key else { continue }
      onTecla([
        "codigo": tecla.keyCode.rawValue,
        "mayus": tecla.modifierFlags.contains(.shift),
        // Con Cmd, Ctrl u Opción es un atajo del sistema, no una página.
        "otroModificador": !tecla.modifierFlags.intersection([.command, .control, .alternate]).isEmpty,
      ])
    }
    let sobran = presses.filter { !esNuestra($0) }
    if !sobran.isEmpty { super.pressesBegan(sobran, with: event) }
  }

  public override func pressesChanged(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let sobran = presses.filter { !esNuestra($0) }
    if !sobran.isEmpty { super.pressesChanged(sobran, with: event) }
  }

  public override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let sobran = presses.filter { !esNuestra($0) }
    if !sobran.isEmpty { super.pressesEnded(sobran, with: event) }
  }

  public override func pressesCancelled(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let sobran = presses.filter { !esNuestra($0) }
    if !sobran.isEmpty { super.pressesCancelled(sobran, with: event) }
  }

  // MARK: Apple Pencil

  public func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
    // Desde iPadOS 17.5 avisa el método nuevo: si llegaran los dos, la goma
    // se alternaría dos veces y el doble toque no haría nada.
    if #available(iOS 17.5, *) { return }
    avisarDobleToque()
  }

  @available(iOS 17.5, *)
  public func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveTap tap: UIPencilInteraction.Tap) {
    avisarDobleToque()
  }

  private func avisarDobleToque() {
    guard lapizActivo else { return }
    onDobleToqueLapiz(["accion": AtrilTeclasView.accionPreferida()])
  }

  /// Lo que el pastor eligió en Ajustes › Apple Pencil para el doble toque.
  static func accionPreferida() -> String {
    switch UIPencilInteraction.preferredTapAction {
    case .ignore: return "ignorar"
    case .switchEraser: return "goma"
    case .switchPrevious: return "anterior"
    case .showColorPalette: return "colores"
    default: return "otra"
    }
  }
}
