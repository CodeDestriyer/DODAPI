using UnityEngine;
using UnityEngine.InputSystem; // новая система ввода

// PUBG-интро: старт в летящем самолёте, камера ЖЁСТКО сзади самолёта (третье лицо).
// В полёте скрыты пистолет и капсула. По F — прыжок (первое лицо, падение),
// самолёт летит дальше и исчезает. Вешается на Player, в поле plane — самолёт.
public class GameIntro : MonoBehaviour
{
    [Header("Самолёт")]
    public Transform plane;
    public float flySpeed = 40f;
    public Vector3 flyDirection = new Vector3(0f, 0f, 1f); // куда летит (мировые оси)
    public float modelYawFix = 0f;                         // если нос смотрит вбок — крути (0/90/-90/180)
    public Vector3 sitOffset = new Vector3(0f, 2f, 0f);
    public float planeDespawnTime = 8f;

    [Header("Камера полёта (строго сзади самолёта)")]
    public float followDistance = 12f;
    public float followHeight = 5f;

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
        Debug.Log("GameIntro: камера СЗАДИ самолёта, полёт по " + flyDirection);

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

        if (planeAlive && plane != null)
        {
            // Летим по курсу и разворачиваем самолёт носом по курсу (+ поправка).
            plane.position += dir * flySpeed * Time.deltaTime;
            if (dir != Vector3.zero)
                plane.rotation = Quaternion.LookRotation(dir) * Quaternion.Euler(0f, modelYawFix, 0f);
        }

        if (onPlane)
        {
            if (plane != null)
            {
                transform.position = plane.position + sitOffset;
                if (dir != Vector3.zero) transform.rotation = Quaternion.LookRotation(dir);
            }

            // Камера строго ЗА спиной самолёта, смотрит вперёд по курсу.
            if (cam != null && plane != null)
            {
                cam.position = plane.position - dir * followDistance + Vector3.up * followHeight;
                cam.rotation = Quaternion.LookRotation(dir);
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
