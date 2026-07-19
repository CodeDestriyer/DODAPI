using UnityEngine;
using UnityEngine.InputSystem; // новая система ввода (она включена в твоём проекте)

// Контроллер персонажа от первого лица.
// Вешается на объект с компонентом CharacterController (капсулу).
// WASD — ходьба, мышь — обзор, Shift — бег, Space — прыжок, Esc — освободить курсор.
[RequireComponent(typeof(CharacterController))]
public class FirstPersonController : MonoBehaviour
{
    [Header("Движение")]
    public float moveSpeed = 5f;        // скорость ходьбы
    public float sprintSpeed = 8f;      // скорость бега (Shift)
    public float jumpHeight = 1.2f;     // высота прыжка
    public float gravity = -19.62f;     // сила притяжения

    [Header("Камера / мышь")]
    public float mouseSensitivity = 0.1f; // чувствительность мыши
    public Transform cameraTransform;     // камера-«глаза» (подцепится сама, если пусто)

    private CharacterController controller;
    private float verticalVelocity; // текущая скорость по вертикали
    private float cameraPitch;      // наклон камеры вверх/вниз

    void Awake()
    {
        controller = GetComponent<CharacterController>();

        // Если камеру не назначили вручную — берём главную камеру сцены
        // и делаем её «глазами» персонажа (ставим внутрь и на уровень головы).
        if (cameraTransform == null)
        {
            Camera cam = GetComponentInChildren<Camera>();
            if (cam == null)
                cam = Camera.main;

            if (cam != null)
            {
                cam.transform.SetParent(transform);
                cam.transform.localPosition = new Vector3(0f, 0.7f, 0f);
                cam.transform.localRotation = Quaternion.identity;
                cameraTransform = cam.transform;
            }
        }
    }

    void Start()
    {
        // Прячем и блокируем курсор в центре экрана.
        Cursor.lockState = CursorLockMode.Locked;
        Cursor.visible = false;
    }

    void Update()
    {
        // Esc — вернуть курсор (удобно, чтобы выйти из режима игры).
        if (Keyboard.current != null && Keyboard.current.escapeKey.wasPressedThisFrame)
        {
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
        }

        HandleLook();
        HandleMovement();
    }

    // Поворот тела влево/вправо и камеры вверх/вниз мышью.
    void HandleLook()
    {
        if (Mouse.current == null) return;

        Vector2 delta = Mouse.current.delta.ReadValue() * mouseSensitivity;

        transform.Rotate(Vector3.up * delta.x); // поворот всего персонажа

        if (cameraTransform != null)
        {
            cameraPitch -= delta.y;
            cameraPitch = Mathf.Clamp(cameraPitch, -85f, 85f);
            cameraTransform.localRotation = Quaternion.Euler(cameraPitch, 0f, 0f);
        }
    }

    // Ходьба + гравитация + прыжок.
    void HandleMovement()
    {
        Keyboard kb = Keyboard.current;
        if (kb == null) return;

        // На земле сбрасываем накопленную вертикальную скорость.
        if (controller.isGrounded && verticalVelocity < 0f)
            verticalVelocity = -2f;

        // Считываем WASD.
        float x = 0f, z = 0f;
        if (kb.aKey.isPressed) x -= 1f;
        if (kb.dKey.isPressed) x += 1f;
        if (kb.sKey.isPressed) z -= 1f;
        if (kb.wKey.isPressed) z += 1f;

        Vector3 move = transform.right * x + transform.forward * z;
        if (move.sqrMagnitude > 1f) move.Normalize(); // по диагонали не быстрее

        float speed = kb.leftShiftKey.isPressed ? sprintSpeed : moveSpeed;
        controller.Move(move * speed * Time.deltaTime);

        // Прыжок.
        if (kb.spaceKey.wasPressedThisFrame && controller.isGrounded)
            verticalVelocity = Mathf.Sqrt(jumpHeight * -2f * gravity);

        // Гравитация.
        verticalVelocity += gravity * Time.deltaTime;
        controller.Move(Vector3.up * verticalVelocity * Time.deltaTime);
    }
}
