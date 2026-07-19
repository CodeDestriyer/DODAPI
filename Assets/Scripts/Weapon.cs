using UnityEngine;
using UnityEngine.InputSystem; // новая система ввода

// Простое оружие с мгновенным попаданием (hitscan).
// Вешается на объект-ствол (или на игрока). Стреляет из центра экрана
// по нажатию левой кнопки мыши.
public class Weapon : MonoBehaviour
{
    [Header("Параметры")]
    public float range = 100f;        // дальность выстрела
    public float damage = 25f;        // урон
    public float impactForce = 300f;  // сила толчка по физ-объектам
    public float fireRate = 8f;       // выстрелов в секунду (для авто-огня)
    public bool automatic = false;    // держать кнопку = очередь

    [Header("Ссылки")]
    public Camera fpsCamera;           // камера-«глаза» (найдётся сама)
    public GameObject muzzleFlash;     // вспышка у дула (необязательно)

    private float nextTimeToFire;

    void Awake()
    {
        // Берём главную камеру, если не назначили вручную.
        if (fpsCamera == null)
            fpsCamera = Camera.main;
    }

    void Update()
    {
        if (Mouse.current == null || fpsCamera == null) return;

        bool wantFire = automatic
            ? Mouse.current.leftButton.isPressed
            : Mouse.current.leftButton.wasPressedThisFrame;

        if (wantFire && Time.time >= nextTimeToFire)
        {
            nextTimeToFire = Time.time + 1f / fireRate;
            Shoot();
        }
    }

    void Shoot()
    {
        // Короткая вспышка у дула.
        if (muzzleFlash != null)
            StartCoroutine(FlashMuzzle());

        // Луч из центра экрана вперёд.
        Ray ray = new Ray(fpsCamera.transform.position, fpsCamera.transform.forward);
        if (Physics.Raycast(ray, out RaycastHit hit, range))
        {
            Debug.Log("Попал в: " + hit.collider.name);

            // Нанести урон, если у цели есть метод TakeDamage (враги добавим позже).
            hit.collider.SendMessage("TakeDamage", damage, SendMessageOptions.DontRequireReceiver);

            // Толкнуть физический объект (если у него есть Rigidbody).
            if (hit.rigidbody != null)
                hit.rigidbody.AddForce(-hit.normal * impactForce);
        }
    }

    System.Collections.IEnumerator FlashMuzzle()
    {
        muzzleFlash.SetActive(true);
        yield return new WaitForSeconds(0.05f);
        muzzleFlash.SetActive(false);
    }
}
