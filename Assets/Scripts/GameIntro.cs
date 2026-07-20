using UnityEngine;
using UnityEngine.InputSystem; // новая система ввода

// Интро в стиле PUBG: игрок стартует в летящем самолёте.
// Камера — сзади-сверху по направлению полёта (видно нос).
// Во время полёта прячем пистолет и капсулу игрока.
// По F игрок прыгает: камера в первое лицо, включаются управление/физика,
// игрок падает, самолёт летит дальше и через несколько секунд исчезает.
// Вешается на Player. В поле plane перетащить самолёт (Piper M350).
public class GameIntro : MonoBehaviour
{
    [Header("Самолёт")]
    public Transform plane;                                 // перетащить самолёт сюда
    public float flySpeed = 40f;                            // скорость полёта
    public Vector3 flyDirection = new Vector3(1f, 0f, 0f);  // куда летит (мировые оси; по X)
    public Vector3 sitOffset = new Vector3(0f, 1.5f, 0f);   // где сидит игрок относительно самолёта
    public float planeDespawnTime = 8f;                     // через сколько сек самолёт исчезнет после прыжка

    [Header("Камера полёта (сзади-сверху)")]
    public float followDistance = 10f; // насколько камера позади самолёта
    public float followHeight = 6f;    // насколько выше самолёта

    private FirstPersonController fpc;
    private CharacterController controller;
    private Transform cam;
    private GameObject gun;             // пистолет (прячем в полёте)
    private MeshRenderer bodyRenderer;  // капсула игрока (прячем в полёте)

    private bool onPlane = true;
    private bool planeAlive = true;
    private float despawnTimer;

    void Start()
    {
        fpc = GetComponent<FirstPersonController>();
        controller = GetComponent<CharacterController>();
        if (Camera.main != null) cam = Camera.main.transform;

        // Пистолет — это объект с компонентом Weapon внутри игрока.
        Weapon w = GetComponentInChildren<Weapon>();
        if (w != null) gun = w.gameObject;

        // Меш капсулы игрока.
        bodyRenderer = GetComponent<MeshRenderer>();

        // Пока летим — выключаем управление, физику, прячем ствол и капсулу.
        if (fpc != null) fpc.enabled = false;
        if (controller != null) controller.enabled = false;
        if (gun != null) gun.SetActive(false);
        if (bodyRenderer != null) bodyRenderer.enabled = false;

        Cursor.lockState = CursorLockMode.Locked;
        Cursor.visible = false;
    }

    void Update()
    {
        Vector3 dir = flyDirection.normalized;

        // Самолёт летит, пока жив.
        if (planeAlive && plane != null)
        {
            plane.position += dir * flySpeed * Time.deltaTime;
            if (dir != Vector3.zero) plane.rotation = Quaternion.LookRotation(dir);
        }

        if (onPlane)
        {
            // Игрок «сидит» на самолёте (точка прыжка).
            if (plane != null)
            {
                transform.position = plane.position + plane.TransformVector(sitOffset);
                transform.rotation = plane.rotation;
            }

            // Камера сзади-сверху, смотрит на самолёт по направлению полёта.
            if (cam != null && plane != null)
            {
                cam.position = plane.position - dir * followDistance + Vector3.up * followHeight;
                cam.LookAt(plane.position);
            }

            if (Keyboard.current != null && Keyboard.current.fKey.wasPressedThisFrame)
                Eject();
        }
        else if (planeAlive)
        {
            // После прыжка самолёт летит дальше и исчезает.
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

        // Камера обратно в «глаза» игрока (первое лицо).
        if (cam != null)
        {
            cam.SetParent(transform);
            cam.localPosition = new Vector3(0f, 0.7f, 0f);
            cam.localRotation = Quaternion.identity;
        }

        // Возвращаем ствол и капсулу.
        if (gun != null) gun.SetActive(true);
        if (bodyRenderer != null) bodyRenderer.enabled = true;

        // Включаем управление и физику — игрок падает и играет обычно.
        if (controller != null) controller.enabled = true;
        if (fpc != null) fpc.enabled = true;

        Debug.Log("Прыжок! Падаем.");
    }
}
