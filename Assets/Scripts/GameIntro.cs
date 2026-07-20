using UnityEngine;
using UnityEngine.InputSystem; // новая система ввода

// Интро в стиле PUBG: игрок стартует в летящем самолёте (вид от 3-го лица,
// камера сверху-сбоку). Самолёт летит вдоль оси X. По F игрок прыгает:
// камера возвращается в первое лицо, включается управление/физика, игрок падает,
// а самолёт продолжает лететь и через несколько секунд исчезает.
// Вешается на Player. В поле plane перетащить самолёт (Piper M350).
public class GameIntro : MonoBehaviour
{
    [Header("Самолёт")]
    public Transform plane;                                  // перетащить самолёт сюда
    public float flySpeed = 40f;                             // скорость полёта
    public Vector3 flyDirection = new Vector3(1f, 0f, 0f);   // куда летит (мировые оси; по X)
    public Vector3 sitOffset = new Vector3(0f, 1.5f, 0f);    // где сидит игрок относительно самолёта
    public float planeDespawnTime = 8f;                      // через сколько сек самолёт исчезнет после прыжка

    [Header("Камера полёта (вид на самолёт сверху-сбоку)")]
    public Vector3 flyCamOffset = new Vector3(-8f, 6f, -8f); // смещение камеры относительно самолёта

    private FirstPersonController fpc;
    private CharacterController controller;
    private Transform cam;
    private bool onPlane = true;   // игрок ещё в самолёте
    private bool planeAlive = true;
    private float despawnTimer;

    void Start()
    {
        fpc = GetComponent<FirstPersonController>();
        controller = GetComponent<CharacterController>();
        if (Camera.main != null) cam = Camera.main.transform;

        // Пока летим — управление и физику игрока выключаем.
        if (fpc != null) fpc.enabled = false;
        if (controller != null) controller.enabled = false;

        Cursor.lockState = CursorLockMode.Locked;
        Cursor.visible = false;
    }

    void Update()
    {
        Vector3 dir = flyDirection.normalized;

        // Самолёт летит вдоль X, пока жив.
        if (planeAlive && plane != null)
        {
            plane.position += dir * flySpeed * Time.deltaTime;
            if (dir != Vector3.zero) plane.rotation = Quaternion.LookRotation(dir);
        }

        if (onPlane)
        {
            // Игрок летит вместе с самолётом.
            if (plane != null)
            {
                transform.position = plane.position + plane.TransformVector(sitOffset);
                transform.rotation = plane.rotation;
            }

            // Камера — вид от третьего лица на самолёт (сверху-сбоку).
            if (cam != null && plane != null)
            {
                cam.position = plane.position + flyCamOffset;
                cam.LookAt(plane.position);
            }

            // Прыжок по F.
            if (Keyboard.current != null && Keyboard.current.fKey.wasPressedThisFrame)
                Eject();
        }
        else if (planeAlive)
        {
            // После прыжка самолёт летит дальше и через время исчезает.
            despawnTimer += Time.deltaTime;
            if (despawnTimer >= planeDespawnTime)
            {
                planeAlive = false;
                if (plane != null) Destroy(plane.gameObject);
            }
        }
    }

    void Eject()
    {
        onPlane = false;

        // Вернуть камеру в «глаза» игрока (первое лицо).
        if (cam != null)
        {
            cam.SetParent(transform);
            cam.localPosition = new Vector3(0f, 0.7f, 0f);
            cam.localRotation = Quaternion.identity;
        }

        // Включаем управление и физику — игрок падает и дальше играет обычно.
        if (controller != null) controller.enabled = true;
        if (fpc != null) fpc.enabled = true;

        Debug.Log("Прыжок! Падаем.");
    }
}
