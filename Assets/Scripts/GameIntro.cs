using UnityEngine;
using UnityEngine.InputSystem; // новая система ввода

// Интро в стиле PUBG: игрок стартует в летящем самолёте, который пересекает
// карту. По нажатию E игрок катапультируется и падает вниз, дальше — обычная игра.
// Вешается на Player. В поле plane перетащить самолёт (Piper M350).
public class GameIntro : MonoBehaviour
{
    [Header("Самолёт")]
    public Transform plane;                                 // перетащить самолёт сюда
    public float flySpeed = 40f;                            // скорость полёта
    public Vector3 sitOffset = new Vector3(0f, 1.5f, 0f);   // где сидит игрок относительно самолёта

    private FirstPersonController fpc;
    private CharacterController controller;
    private bool flying = true;

    void Start()
    {
        fpc = GetComponent<FirstPersonController>();
        controller = GetComponent<CharacterController>();

        // Пока летим — управление и физику игрока выключаем.
        if (fpc != null) fpc.enabled = false;
        if (controller != null) controller.enabled = false;

        // Прячем курсор сразу.
        Cursor.lockState = CursorLockMode.Locked;
        Cursor.visible = false;
    }

    void Update()
    {
        if (!flying) return;

        // Самолёт летит вперёд, игрок летит вместе с ним.
        if (plane != null)
        {
            plane.position += plane.forward * flySpeed * Time.deltaTime;
            transform.position = plane.position + plane.TransformVector(sitOffset);
            transform.rotation = plane.rotation;
        }

        // Катапультирование по клавише E.
        if (Keyboard.current != null && Keyboard.current.fKey.wasPressedThisFrame)
            Eject();
    }

    void Eject()
    {
        flying = false;

        // Включаем управление и физику — игрок падает и дальше играет обычно.
        if (controller != null) controller.enabled = true;
        if (fpc != null) fpc.enabled = true;

        Debug.Log("Катапультирование! Падаем.");
    }
}
