using UnityEngine;
using UnityEngine.InputSystem; // новая система ввода

// PUBG-интро: самолёт летит вдоль СВОЕЙ локальной оси (куда повёрнут в редакторе).
// Камера жёстко сзади по этой же оси. В полёте скрыты пистолет и капсула.
// По F — прыжок (первое лицо, падение), самолёт летит дальше и исчезает.
// Вешается на Player, в поле plane — самолёт. Направление = поворот самолёта.
public class GameIntro : MonoBehaviour
{
    [Header("Самолёт")]
    public Transform plane;
    public float flySpeed = 40f;
    public Vector3 localFlyAxis = new Vector3(1f, 0f, 0f); // локальная ось самолёта, вдоль которой летит (нос)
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
        Debug.Log("GameIntro: полёт по ЛОКАЛЬНОЙ оси самолёта, камера сзади");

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
        if (plane == null) return;

        // Направление полёта — локальная ось самолёта, переведённая в мир.
        Vector3 worldDir = plane.TransformDirection(localFlyAxis).normalized;

        // Самолёт летит вдоль своей оси (поворот НЕ трогаем — рулишь им в редакторе).
        if (planeAlive)
            plane.position += worldDir * flySpeed * Time.deltaTime;

        if (onPlane)
        {
            transform.position = plane.position + sitOffset;
            transform.rotation = Quaternion.LookRotation(worldDir);

            // Камера строго ЗА хвостом самолёта, смотрит вперёд по курсу.
            if (cam != null)
            {
                cam.position = plane.position - worldDir * followDistance + Vector3.up * followHeight;
                cam.rotation = Quaternion.LookRotation(worldDir);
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
                Destroy(plane.gameObject);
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
