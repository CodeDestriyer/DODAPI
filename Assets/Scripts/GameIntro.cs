using UnityEngine;
using UnityEngine.InputSystem;

// PUBG-интро: старт в летящем самолёте, камера сзади-сверху по курсу.
// В полёте скрыты пистолет и капсула. По F — прыжок (первое лицо, падение),
// самолёт летит дальше и исчезает. Вешается на Player, в поле plane — самолёт.
<<<<<<< Updated upstream
// Поворот самолёта НЕ трогаем: разверни его носом по нужной оси в редакторе.
=======
>>>>>>> Stashed changes
public class GameIntro : MonoBehaviour
{
    [Header("Самолёт")]
    public Transform plane;
    public float flySpeed = 40f;
<<<<<<< Updated upstream
    public Vector3 flyDirection = new Vector3(1f, 0f, 0f);   // куда летит (мировые оси)
    public Vector3 sitOffset = new Vector3(0f, 2f, 0f);      // где игрок относительно самолёта (мировые оси)
    public float planeDespawnTime = 8f;

    [Header("Камера полёта (сзади-сверху)")]
    public float followDistance = 12f;
=======
    public Vector3 flyDirection = new Vector3(1f, 0f, 0f);
    public Vector3 sitOffset = new Vector3(0f, 1.5f, 0f);
    public float planeDespawnTime = 8f;

    [Header("Камера полёта (сзади-сверху)")]
    public float followDistance = 10f;
>>>>>>> Stashed changes
    public float followHeight = 6f;

    private FirstPersonController fpc;
    private CharacterController controller;
    private Transform cam;
    private GameObject gun;
    private MeshRenderer bodyRenderer;

    private bool onPlane = true;
    private bool planeAlive = true;
    private float despawnTimer;

    void Start()
    {
        Debug.Log("GameIntro активен: камера сзади-сверху, полёт по " + flyDirection);

        fpc = GetComponent<FirstPersonController>();
        controller = GetComponent<CharacterController>();
        if (Camera.main != null) cam = Camera.main.transform;

        Weapon w = GetComponentInChildren<Weapon>();
        if (w != null) gun = w.gameObject;

        bodyRenderer = GetComponent<MeshRenderer>();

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

<<<<<<< Updated upstream
        // Самолёт просто летит вперёд по оси (поворот не меняем).
=======
>>>>>>> Stashed changes
        if (planeAlive && plane != null)
            plane.position += dir * flySpeed * Time.deltaTime;

        if (onPlane)
        {
<<<<<<< Updated upstream
            // Игрок «сидит» над самолётом (точка прыжка), смотрит по курсу.
=======
>>>>>>> Stashed changes
            if (plane != null)
            {
                transform.position = plane.position + sitOffset;
                if (dir != Vector3.zero) transform.rotation = Quaternion.LookRotation(dir);
            }

<<<<<<< Updated upstream
            // Камера сзади-сверху относительно направления полёта.
=======
>>>>>>> Stashed changes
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

        if (cam != null)
        {
            cam.SetParent(transform);
            cam.localPosition = new Vector3(0f, 0.7f, 0f);
            cam.localRotation = Quaternion.identity;
        }

        if (gun != null) gun.SetActive(true);
        if (bodyRenderer != null) bodyRenderer.enabled = true;

        if (controller != null) controller.enabled = true;
        if (fpc != null) fpc.enabled = true;

        Debug.Log("Прыжок! Падаем.");
    }
}